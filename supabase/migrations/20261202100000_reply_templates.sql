-- Plantillas de respuesta a los mensajes de contacto (FR-064).
-- Ticket #168. PRD: docs/prd/w11a-correos-base.md, RF-6.
-- Modelo: docs/modelo-de-datos.md, sección 11.
--
-- Una plantilla no se borra: se desactiva. Cada escritura del panel es una
-- función, que decide con la fila bloqueada. Son `security invoker`: las
-- políticas de RLS siguen mandando.

create table public.reply_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- No cambia después de creada: ninguna sesión puede actualizar la columna.
  locale text not null references public.languages (code),
  subject text not null,
  body text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Los mismos límites que `src/lib/admin/reply-templates.ts`.
  constraint reply_templates_name_check
    check (name ~ '\S' and char_length(name) <= 80),
  constraint reply_templates_subject_check
    check (subject ~ '\S' and char_length(subject) <= 150),
  constraint reply_templates_body_check
    check (body ~ '\S' and char_length(body) <= 5000)
);

comment on table public.reply_templates is
  'scope: web. Un texto base para contestar un mensaje (FR-064). Solo un admin la lee y la escribe; no se borra, se desactiva.';

create index reply_templates_locale_sort_order_idx
  on public.reply_templates (locale, sort_order, created_at, id);

create trigger reply_templates_set_updated_at
  before update on public.reply_templates
  for each row
  execute function public.set_updated_at();

alter table public.reply_templates enable row level security;

revoke all on table public.reply_templates
  from public, anon, authenticated, service_role;
grant select, insert on table public.reply_templates to authenticated;
grant update (name, subject, body, sort_order, is_active)
  on table public.reply_templates to authenticated;
grant select, insert, update, delete
  on table public.reply_templates to service_role;

create policy reply_templates_select on public.reply_templates
  for select
  to authenticated
  using ((select public.is_admin()));

create policy reply_templates_insert on public.reply_templates
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy reply_templates_update on public.reply_templates
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create function public.assert_reply_template_editor()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'solo un admin edita las plantillas de respuesta'
      using errcode = '42501';
  end if;
end;
$$;

-- Nace activa y al final del orden de su idioma. El orden en que el panel las
-- lista es `sort_order, created_at, id`: quien lo cambia toma el mismo
-- bloqueo.
create function public.create_reply_template(
  p_locale text,
  p_name text,
  p_subject text,
  p_body text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  new_id uuid;
  new_sort_order integer;
begin
  perform public.assert_reply_template_editor();
  perform pg_advisory_xact_lock(
    hashtext('public.reply_templates.sort_order')
  );

  insert into public.reply_templates (locale, name, subject, body, sort_order)
  select p_locale, p_name, p_subject, p_body,
         coalesce(max(sort_order), 0) + 1
  from public.reply_templates
  where locale = p_locale
  returning id, sort_order into new_id, new_sort_order;

  return jsonb_build_object('id', new_id, 'sort_order', new_sort_order);
end;
$$;

-- Escribe los campos que llegan en `p_changes` (nombre, asunto o cuerpo).
-- `p_expected` trae lo que había en ellos cuando se decidió el cambio: si ya
-- es otra cosa, no escribe. El idioma no se toca. Devuelve los tres textos de
-- antes y de después, leídos con la fila bloqueada.
create function public.save_reply_template(
  p_id uuid,
  p_changes jsonb,
  p_expected jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  previous jsonb;
  saved jsonb;
begin
  perform public.assert_reply_template_editor();
  select jsonb_build_object('name', name, 'subject', subject, 'body', body)
  into previous
  from public.reply_templates where id = p_id for update;
  if not found then
    raise exception 'la plantilla % no existe', p_id using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from jsonb_object_keys(p_changes) as touched (field)
    where previous ->> touched.field
      is distinct from p_expected ->> touched.field
  ) then
    raise exception 'reply_templates_stale_check: la plantilla cambió'
      using errcode = '23514';
  end if;

  update public.reply_templates
  set name = coalesce(p_changes ->> 'name', name),
      subject = coalesce(p_changes ->> 'subject', subject),
      body = coalesce(p_changes ->> 'body', body)
  where id = p_id
  returning jsonb_build_object('name', name, 'subject', subject, 'body', body)
  into saved;

  return jsonb_build_object('before', previous, 'after', saved);
end;
$$;

-- Activa o desactiva. Dice si hubo un cambio.
create function public.set_reply_template_active(
  p_id uuid,
  p_is_active boolean
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  was_active boolean;
begin
  perform public.assert_reply_template_editor();
  select is_active into was_active
  from public.reply_templates where id = p_id for update;
  if not found then
    raise exception 'la plantilla % no existe', p_id using errcode = 'P0002';
  end if;
  if was_active = p_is_active then
    return false;
  end if;

  update public.reply_templates set is_active = p_is_active where id = p_id;
  return true;
end;
$$;

-- Intercambia la plantilla con su vecina (`up` o `down`) del mismo idioma.
-- Devuelve la posición anterior y la nueva, desde 1, o nulo si ya estaba en el
-- extremo.
create function public.move_reply_template(p_id uuid, p_direction text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  template_locale text;
  ordered_ids uuid[];
  old_position integer;
  new_position integer;
begin
  perform public.assert_reply_template_editor();
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception 'dirección desconocida: %', p_direction
      using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(
    hashtext('public.reply_templates.sort_order')
  );

  select locale into template_locale
  from public.reply_templates where id = p_id;
  if not found then
    raise exception 'la plantilla % no existe', p_id using errcode = 'P0002';
  end if;
  select array_agg(id order by sort_order, created_at, id) into ordered_ids
  from public.reply_templates
  where locale = template_locale;
  old_position := array_position(ordered_ids, p_id);
  new_position := old_position + case p_direction when 'up' then -1 else 1 end;
  if new_position < 1 or new_position > cardinality(ordered_ids) then
    return null;
  end if;

  -- Con dos valores iguales no habría nada que intercambiar (las filas hechas
  -- a mano nacen en cero): primero cada una queda con su posición.
  if exists (
    select 1 from public.reply_templates
    where locale = template_locale
    group by sort_order having count(*) > 1
  ) then
    update public.reply_templates as template
    set sort_order = array_position(ordered_ids, template.id)
    where template.locale = template_locale
      and template.sort_order
        is distinct from array_position(ordered_ids, template.id);
  end if;

  update public.reply_templates as template
  set sort_order = other.sort_order
  from public.reply_templates as other
  where (template.id, other.id) in (
    (p_id, ordered_ids[new_position]),
    (ordered_ids[new_position], p_id)
  );

  return jsonb_build_object('from', old_position, 'to', new_position);
end;
$$;

revoke all on function
  public.assert_reply_template_editor(),
  public.create_reply_template(text, text, text, text),
  public.save_reply_template(uuid, jsonb, jsonb),
  public.set_reply_template_active(uuid, boolean),
  public.move_reply_template(uuid, text)
from public, anon;

grant execute on function
  public.assert_reply_template_editor(),
  public.create_reply_template(text, text, text, text),
  public.save_reply_template(uuid, jsonb, jsonb),
  public.set_reply_template_active(uuid, boolean),
  public.move_reply_template(uuid, text)
to authenticated, service_role;

-- Los textos iniciales. Son contenido: el equipo los ajusta desde el panel.
-- `{nombre}` se reemplaza por el nombre de quien escribió.
insert into public.reply_templates (locale, sort_order, name, subject, body)
values
  ('es', 1, 'Información de camps', 'Información sobre los Volleyball Camps',
   E'Hola {nombre},\n\nGracias por tu interés en los Volleyball Camps de VolleyTip. Cuéntanos en qué ciudad estás, y la edad y el nivel de quien quiere participar, para enviarte las fechas y los cupos que tenemos.\n\nUn saludo,\nEquipo VolleyTip'),
  ('es', 2, 'Estado de un pedido', 'Sobre tu pedido en VolleyTip',
   E'Hola {nombre},\n\nGracias por escribirnos. Estamos revisando tu pedido y te contamos cómo va. Si todavía no nos enviaste el número del pedido, respóndenos con él para ubicarlo más rápido.\n\nUn saludo,\nEquipo VolleyTip'),
  ('es', 3, 'Propuesta de marca recibida', 'Recibimos tu propuesta',
   E'Hola {nombre},\n\nRecibimos tu propuesta. Gracias por pensar en VolleyTip. La vamos a revisar con el equipo y te respondemos con los siguientes pasos.\n\nUn saludo,\nEquipo VolleyTip'),
  ('es', 4, 'Gracias por la sugerencia de tip', 'Gracias por tu sugerencia',
   E'Hola {nombre},\n\nGracias por sugerirnos un tip. Lo anotamos en nuestra lista de ideas y lo tendremos en cuenta para los próximos videos.\n\nUn saludo,\nEquipo VolleyTip'),
  ('en', 1, 'Camp information', 'About our Volleyball Camps',
   E'Hi {nombre},\n\nThanks for your interest in the VolleyTip Volleyball Camps. Tell us which city you are in, plus the age and level of the player, and we will send you the dates and open spots.\n\nBest,\nThe VolleyTip team'),
  ('en', 2, 'Order status', 'About your VolleyTip order',
   E'Hi {nombre},\n\nThanks for reaching out. We are checking on your order and will let you know where it stands. If you have not sent us the order number yet, reply with it so we can find it faster.\n\nBest,\nThe VolleyTip team'),
  ('en', 3, 'Brand proposal received', 'We received your proposal',
   E'Hi {nombre},\n\nWe received your proposal. Thank you for thinking of VolleyTip. We will review it as a team and get back to you with the next steps.\n\nBest,\nThe VolleyTip team'),
  ('en', 4, 'Thanks for the tip suggestion', 'Thanks for your suggestion',
   E'Hi {nombre},\n\nThanks for suggesting a tip. We added it to our list of ideas and will keep it in mind for upcoming videos.\n\nBest,\nThe VolleyTip team');
