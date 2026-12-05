-- Las respuestas a un mensaje de contacto (FR-064). Ticket #169.
-- PRD: docs/prd/w11a-correos-base.md, RF-7.
-- Modelo: docs/modelo-de-datos.md, sección 11.

-- `inbound` la usará #171 para guardar lo que contesta la persona.
create type public.reply_direction as enum ('outbound', 'inbound');
-- `pending`: guardada y sin saber todavía cómo terminó su envío.
create type public.reply_status as enum ('pending', 'sent', 'unsent', 'bounced');

create table public.message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  direction public.reply_direction not null default 'outbound',
  -- Quién del equipo la escribió. Nulo en lo que llega de fuera.
  author_id uuid references public.profiles (id),
  subject text not null,
  -- Texto de una persona: nunca se interpreta como HTML.
  body text not null,
  -- La pone el formulario: enviarlo dos veces deja una sola respuesta.
  submission_key uuid unique,
  email_log_id uuid references public.email_log (id),
  status public.reply_status not null default 'pending',
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint message_replies_author_check
    check (direction = 'inbound' or author_id is not null),
  -- El largo es el de lo que escribe el equipo; lo que llegue de fuera lo
  -- decide #171.
  constraint message_replies_subject_check
    check (direction = 'inbound'
      or (subject ~ '\S' and char_length(subject) <= 150)),
  constraint message_replies_body_check
    check (direction = 'inbound'
      or (body ~ '\S' and char_length(body) <= 5000))
);

comment on table public.message_replies is
  'scope: web. La conversación de un mensaje de contacto (FR-064). Solo un admin la lee y la escribe; una respuesta no se edita ni se borra. El contenido es texto de una persona.';

create index message_replies_message_idx
  on public.message_replies (message_id, created_at, id);
create index message_replies_email_log_idx
  on public.message_replies (email_log_id);

alter table public.message_replies enable row level security;

revoke all on table public.message_replies
  from public, anon, authenticated, service_role;
grant select on table public.message_replies to authenticated;
grant insert (message_id, author_id, subject, body, submission_key)
  on table public.message_replies to authenticated;
-- Solo cómo terminó el envío: lo escrito no se cambia.
grant update (status, error, email_log_id, sent_at)
  on table public.message_replies to authenticated;
grant select, insert, update, delete
  on table public.message_replies to service_role;

create policy message_replies_select on public.message_replies
  for select
  to authenticated
  using ((select public.is_admin()));

create policy message_replies_insert on public.message_replies
  for insert
  to authenticated
  with check ((select public.is_admin()) and author_id = (select auth.uid()));

create policy message_replies_update on public.message_replies
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Guarda la respuesta antes de enviarla. Con una llave ya usada devuelve la
-- que se guardó, con sus textos, y no crea otra. El mensaje queda bloqueado:
-- archivarlo a la vez espera.
create function public.create_message_reply(
  p_message_id uuid,
  p_submission_key uuid,
  p_subject text,
  p_body text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_status public.message_status;
  v_reply public.message_replies;
  v_is_new boolean := false;
begin
  if not public.is_admin() then
    raise exception 'solo un admin responde mensajes' using errcode = '42501';
  end if;

  select status into v_status
  from public.messages where id = p_message_id for update;
  if not found then
    raise exception 'el mensaje % no existe', p_message_id
      using errcode = 'P0002';
  end if;

  select * into v_reply
  from public.message_replies where submission_key = p_submission_key;
  if not found then
    if v_status = 'archived' then
      raise exception 'message_replies_archived_check: mensaje archivado'
        using errcode = '23514';
    end if;
    insert into public.message_replies
      (message_id, author_id, subject, body, submission_key)
    values
      (p_message_id, auth.uid(), p_subject, p_body, p_submission_key)
    returning * into v_reply;
    v_is_new := true;
  elsif v_reply.message_id <> p_message_id then
    raise exception 'message_replies_foreign_key_check: llave de otro mensaje'
      using errcode = '23514';
  end if;

  return jsonb_build_object(
    'id', v_reply.id,
    'message_id', v_reply.message_id,
    'subject', v_reply.subject,
    'body', v_reply.body,
    'is_new', v_is_new
  );
end;
$$;

-- Anota cómo terminó un envío y mueve el estado del mensaje, en una sola
-- transacción. La llaman el panel, al enviar, y el disparador de `email_log`,
-- con los reintentos y los avisos de Resend. El mensaje solo cambia cuando la
-- respuesta cambia de estado: repetirlo no vuelve a tocar un mensaje que
-- alguien reabrió.
create function public.settle_message_reply(
  p_reply_id uuid,
  p_status public.reply_status,
  p_email_log_id uuid default null,
  p_error text default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_reply public.message_replies;
begin
  select * into v_reply
  from public.message_replies where id = p_reply_id for update;
  -- Un rebote es definitivo.
  if not found or v_reply.status = 'bounced' then
    return;
  end if;

  update public.message_replies
  set status = p_status,
    email_log_id = coalesce(p_email_log_id, email_log_id),
    error = case when p_status = 'unsent' then p_error end,
    sent_at = case
      when p_status = 'unsent' then null
      else coalesce(sent_at, now())
    end
  where id = p_reply_id;

  if v_reply.status = p_status then
    return;
  end if;

  if p_status = 'sent' then
    update public.messages
    set status = 'answered',
      answered_by = v_reply.author_id,
      answered_at = now()
    where id = v_reply.message_id and status = 'new';
  -- Un rebote, o un envío que el proveedor dio por fallido después de
  -- aceptarlo: alguien tiene que volver a atender el mensaje.
  elsif p_status = 'bounced' or v_reply.status = 'sent' then
    update public.messages
    set status = 'new', answered_by = null, answered_at = null
    where id = v_reply.message_id;
  end if;
end;
$$;

-- El correo de una respuesta se reconoce por su llave de idempotencia, que
-- existe desde antes de que la respuesta sepa cuál es su fila.
create function public.sync_message_reply_delivery()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_reply_id uuid;
  v_status public.reply_status;
begin
  -- Como uuid, para buscar por la clave primaria.
  select id into v_reply_id
  from public.message_replies
  where id = substr(new.idempotency_key, length('message-reply:') + 1)::uuid;
  if v_reply_id is null then
    return null;
  end if;

  v_status := case
    when new.status::text in ('sent', 'delayed', 'delivered', 'complained')
      then 'sent'
    when new.status::text = 'bounced' then 'bounced'
    when new.status::text = 'failed' or new.last_error is not null then 'unsent'
  end;
  if v_status is not null then
    perform public.settle_message_reply(
      v_reply_id,
      v_status,
      new.id,
      coalesce(new.last_error, new.delivery_reason)
    );
  end if;
  return null;
end;
$$;

create trigger email_log_sync_message_reply
  after update of status, last_error on public.email_log
  for each row
  when (new.idempotency_key like 'message-reply:%')
  execute function public.sync_message_reply_delivery();

revoke all on function
  public.create_message_reply(uuid, uuid, text, text),
  public.settle_message_reply(uuid, public.reply_status, uuid, text),
  public.sync_message_reply_delivery()
from public, anon;

grant execute on function
  public.create_message_reply(uuid, uuid, text, text),
  public.settle_message_reply(uuid, public.reply_status, uuid, text)
to authenticated, service_role;
