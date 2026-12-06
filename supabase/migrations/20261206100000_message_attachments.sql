-- Los adjuntos de una respuesta (FR-064). Ticket #170.
-- PRD: docs/prd/w11a-correos-base.md, RF-8 y decisión 6.
-- Modelo: docs/modelo-de-datos.md, sección 11.

-- Privado: no tiene dirección pública. Se descarga con un enlace firmado.
insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values (
  'message-attachments',
  'message-attachments',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
);

create policy message_attachments_objects_select on storage.objects
  for select
  to authenticated
  using (bucket_id = 'message-attachments' and (select public.is_admin()));

create policy message_attachments_objects_insert on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'message-attachments' and (select public.is_admin()));

create table public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  reply_id uuid not null
    references public.message_replies (id) on delete cascade,
  -- El orden en que se eligieron.
  position smallint not null,
  -- El que traía el archivo. Texto de una persona.
  original_name text not null,
  -- Limpio: el que lleva el correo y la descarga.
  stored_name text not null,
  content_type text not null,
  size_bytes integer not null,
  path text not null unique,
  created_at timestamptz not null default now(),
  -- Cinco por respuesta, como mucho.
  constraint message_attachments_position_check
    check (position between 1 and 5),
  constraint message_attachments_reply_position_key unique (reply_id, position),
  constraint message_attachments_original_name_check
    check (char_length(original_name) between 1 and 255),
  constraint message_attachments_stored_name_check
    check (stored_name ~ '^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$'),
  constraint message_attachments_content_type_check
    check (content_type in
      ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  constraint message_attachments_size_check
    check (size_bytes between 1 and 10485760)
);

comment on table public.message_attachments is
  'scope: web. Los archivos de una respuesta a un mensaje (FR-064). Solo un admin la lee y la escribe; no se edita ni se borra. El archivo vive en el bucket privado message-attachments.';

alter table public.message_attachments enable row level security;

revoke all on table public.message_attachments
  from public, anon, authenticated, service_role;
grant select on table public.message_attachments to authenticated;
grant insert
  (reply_id, position, original_name, stored_name, content_type, size_bytes,
    path)
  on table public.message_attachments to authenticated;
grant select, insert, update, delete
  on table public.message_attachments to service_role;

create policy message_attachments_select on public.message_attachments
  for select
  to authenticated
  using ((select public.is_admin()));

create policy message_attachments_insert on public.message_attachments
  for insert
  to authenticated
  with check ((select public.is_admin()));

-- Para retirar lo que se subió de una respuesta que no quedó guardada. El
-- archivo de un adjunto guardado no se borra.
create policy message_attachments_objects_delete on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'message-attachments'
    and (select public.is_admin())
    and not exists (
      select 1 from public.message_attachments as saved
      where saved.path = storage.objects.name
    )
  );

-- La respuesta y sus adjuntos se guardan juntos: o quedan los dos o ninguno.
drop function public.create_message_reply(uuid, uuid, text, text);

create function public.create_message_reply(
  p_message_id uuid,
  p_submission_key uuid,
  p_subject text,
  p_body text,
  p_attachments jsonb default '[]'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_status public.message_status;
  v_reply public.message_replies;
  v_attachments jsonb;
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
    insert into public.message_attachments
      (reply_id, position, original_name, stored_name, content_type,
        size_bytes, path)
    select v_reply.id, item.position, item.value ->> 'original_name',
      item.value ->> 'stored_name', item.value ->> 'content_type',
      (item.value ->> 'size_bytes')::integer, item.value ->> 'path'
    from jsonb_array_elements(p_attachments)
      with ordinality as item (value, position);
    v_is_new := true;
  elsif v_reply.message_id <> p_message_id then
    raise exception 'message_replies_foreign_key_check: llave de otro mensaje'
      using errcode = '23514';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'original_name', original_name, 'size_bytes', size_bytes)
      order by position),
    '[]')
  into v_attachments
  from public.message_attachments where reply_id = v_reply.id;

  return jsonb_build_object(
    'id', v_reply.id,
    'message_id', v_reply.message_id,
    'subject', v_reply.subject,
    'body', v_reply.body,
    'attachments', v_attachments,
    'is_new', v_is_new
  );
end;
$$;

revoke all on function
  public.create_message_reply(uuid, uuid, text, text, jsonb)
from public, anon;

grant execute on function
  public.create_message_reply(uuid, uuid, text, text, jsonb)
to authenticated, service_role;
