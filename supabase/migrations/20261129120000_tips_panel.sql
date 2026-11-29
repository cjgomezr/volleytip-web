-- Los tips en el panel: su lista y la creación de un borrador (FR-060).
-- Ticket #153. PRD: docs/prd/w4-tips.md, RF-7.
--
-- Las dos funciones son `security invoker`: las políticas de RLS siguen
-- mandando.

-- ---------------------------------------------------------------------------
-- search_panel_tips: la lista del panel, con sus filtros
-- ---------------------------------------------------------------------------

-- `state` es el estado como lo ve el panel: un publicado con fecha futura está
-- programado. `published_at` solo llega si el tip salió o va a salir: no en un
-- borrador ni en un retirado antes de su fecha. `listed_at` ordena y fecha la
-- lista: la publicación o, sin ella, la creación. Lo buscado se compara con el
-- título en español, sin distinguir mayúsculas ni tildes, y es texto: no hay
-- comodines. El orden y la página los pide quien llama.
create function public.search_panel_tips(
  p_query text default null,
  p_state text default null,
  p_fundamental public.tip_fundamental default null,
  p_tip_id uuid default null
)
returns table (
  id uuid,
  slug text,
  title_es text,
  has_english boolean,
  thumbnail_url text,
  fundamental public.tip_fundamental,
  level public.tip_level,
  state text,
  published_at timestamptz,
  listed_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    tip.id,
    tip.slug,
    spanish.title,
    exists (
      select 1 from public.tip_translations as english
      where english.tip_id = tip.id and english.locale = 'en'
    ),
    tip.thumbnail_url,
    tip.fundamental,
    tip.level,
    shown.state,
    shown.published_at,
    coalesce(shown.published_at, tip.created_at)
  from public.tips as tip
  left join public.tip_translations as spanish
    on spanish.tip_id = tip.id and spanish.locale = 'es'
  cross join lateral (
    select
      case
        when tip.status = 'published' and tip.published_at > now()
          then 'scheduled'
        else tip.status::text
      end as state,
      case
        when tip.status = 'published'
          or (tip.status = 'retired' and tip.published_at <= now())
          then tip.published_at
      end as published_at
  ) as shown
  where (p_tip_id is null or tip.id = p_tip_id)
    and (p_state is null or shown.state = p_state)
    and (p_fundamental is null or tip.fundamental = p_fundamental)
    and (
      coalesce(p_query, '') !~ '\S'
      or position(
        lower(extensions.unaccent(
          'extensions.unaccent'::regdictionary,
          normalize(btrim(p_query, E' \t\r\n'), nfc)
        ))
        in lower(extensions.unaccent(
          'extensions.unaccent'::regdictionary,
          normalize(coalesce(spanish.title, ''), nfc)
        ))
      ) > 0
    );
$$;

comment on function public.search_panel_tips(
  text, text, public.tip_fundamental, uuid
) is
  'Los tips como los lista el panel, con su estado (incluido programado) y sus filtros. A quien no es admin RLS solo le deja los públicos.';

revoke all on function public.search_panel_tips(
  text, text, public.tip_fundamental, uuid
) from public, anon;
grant execute on function public.search_panel_tips(
  text, text, public.tip_fundamental, uuid
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- create_tip: un borrador y su título, en una sola operación
-- ---------------------------------------------------------------------------

-- `p_slug` es la dirección que sale del título. Si ya es de otro tip, prueba
-- con `-2`, `-3`, hasta la primera libre. `on conflict` hace que dos
-- creaciones a la vez tampoco choquen: la segunda espera a la primera.
create function public.create_tip(p_title text, p_slug text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  new_id uuid;
  new_slug text := p_slug;
  suffix integer := 1;
begin
  if not public.is_admin() then
    raise exception 'solo un admin crea tips' using errcode = '42501';
  end if;

  loop
    insert into public.tips (slug) values (new_slug)
    on conflict on constraint tips_slug_key do nothing
    returning tips.id into new_id;
    exit when new_id is not null;
    suffix := suffix + 1;
    new_slug := p_slug || '-' || suffix;
  end loop;

  insert into public.tip_translations (tip_id, locale, title)
  values (new_id, 'es', p_title);

  return jsonb_build_object('id', new_id, 'slug', new_slug);
end;
$$;

comment on function public.create_tip(text, text) is
  'Crea un tip en borrador, sin video, con su título en español y una dirección libre. Solo un admin.';

-- Sin `service_role`: crear exige un admin con sesión.
revoke all on function public.create_tip(text, text)
  from public, anon, service_role;
grant execute on function public.create_tip(text, text) to authenticated;
