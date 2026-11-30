-- El editor de un tip en el panel: guardar, publicar y destacar, y la
-- dirección que queda fija tras la primera publicación (FR-060).
-- Ticket #154. PRD: docs/prd/w4-tips.md, RF-7 y decisión 7.
--
-- Las funciones que se llaman desde la API son `security invoker`: las
-- políticas de RLS siguen mandando.

-- ---------------------------------------------------------------------------
-- La primera publicación: desde entonces la dirección no cambia
-- ---------------------------------------------------------------------------

alter table public.tips add column first_published_at timestamptz;

comment on column public.tips.first_published_at is
  'Cuándo salió (o va a salir) por primera vez. La mantiene un trigger. Una vez pasada, la dirección queda fija.';

update public.tips set first_published_at = published_at
where status = 'published'
  or (status = 'retired' and published_at <= now());

-- Mientras la fecha no llegue, el tip no ha salido: reprogramarlo la mueve y
-- retirarlo la borra. Cuando llega, ya hay enlaces que se pudieron compartir.
create function public.track_tip_first_publication()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.first_published_at <= now() then
      if new.slug is distinct from old.slug then
        raise exception 'tips_slug_locked_check: la dirección de un tip publicado no cambia'
          using errcode = '23514';
      end if;
      new.first_published_at := old.first_published_at;
      return new;
    end if;
  end if;
  new.first_published_at :=
    case when new.status = 'published' then new.published_at end;
  return new;
end;
$$;

create trigger tips_track_first_publication
  before insert or update on public.tips
  for each row
  execute function public.track_tip_first_publication();

-- ---------------------------------------------------------------------------
-- save_tip: los campos, los textos y la publicación, en una sola operación
-- ---------------------------------------------------------------------------

-- Lo que el panel compara y registra de un tip. `state` es el estado como lo
-- ve el panel.
create function public.tip_snapshot(p_tip_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'slug', tip.slug,
    'state',
      case
        when tip.status = 'published' and tip.published_at > now()
          then 'scheduled'
        else tip.status::text
      end,
    'published_at', tip.published_at,
    'fundamental', tip.fundamental,
    'level', tip.level,
    'tiktok_url', tip.tiktok_url,
    'promo', tip.promo,
    'translations', coalesce(
      (
        select jsonb_object_agg(
          translation.locale,
          jsonb_build_object(
            'title', translation.title,
            'achievement', translation.achievement,
            'keys', to_jsonb(translation.keys),
            'common_error', translation.common_error,
            'practice', translation.practice
          )
        )
        from public.tip_translations as translation
        where translation.tip_id = tip.id
      ),
      '{}'::jsonb
    )
  )
  from public.tips as tip
  where tip.id = p_tip_id;
$$;

-- `p_translations`: [{"locale", "title", "achievement", "keys",
-- "common_error", "practice"}]. Escribe esas y quita las de
-- `p_removed_locales`; las de otros idiomas no se tocan.
--
-- Sin `p_published_at`, un publicado conserva su fecha, publicar usa la de
-- ahora y lo demás queda sin fecha. `p_video`, si llega, son los datos del
-- video que se verificó en Bunny: {"bunny_video_id", "orientation",
-- "duration_seconds", "thumbnail_url"}. Devuelve el tip de antes y de
-- después, leídos con la fila bloqueada.
create function public.save_tip(
  p_tip_id uuid,
  p_slug text,
  p_fundamental public.tip_fundamental,
  p_level public.tip_level,
  p_tiktok_url text,
  p_promo jsonb,
  p_published_at timestamptz,
  p_translations jsonb,
  p_removed_locales text[],
  p_publish boolean,
  p_video jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  current_tip public.tips%rowtype;
  new_status public.publish_status;
  previous jsonb;
begin
  if not public.is_admin() then
    raise exception 'solo un admin edita tips' using errcode = '42501';
  end if;
  -- El bloqueo de la fila pone en fila dos guardados del mismo tip.
  select * into current_tip
  from public.tips where id = p_tip_id for update;
  if not found then
    raise exception 'el tip % no existe', p_tip_id using errcode = 'P0002';
  end if;
  if p_video is not null
    and current_tip.bunny_video_id
      is distinct from p_video ->> 'bunny_video_id'
  then
    raise exception 'tips_video_changed_check: el video del tip cambió'
      using errcode = '23514';
  end if;

  previous := public.tip_snapshot(p_tip_id);
  new_status := case
    when p_publish then 'published'::public.publish_status
    else current_tip.status
  end;

  update public.tips set
    slug = p_slug,
    fundamental = p_fundamental,
    level = p_level,
    tiktok_url = p_tiktok_url,
    promo = p_promo,
    status = new_status,
    published_at = coalesce(
      p_published_at,
      case
        when current_tip.status = 'published' then current_tip.published_at
        when p_publish then now()
      end
    ),
    orientation = coalesce(
      (p_video ->> 'orientation')::public.tip_orientation, orientation
    ),
    duration_seconds = coalesce(
      (p_video ->> 'duration_seconds')::integer, duration_seconds
    ),
    thumbnail_url = coalesce(p_video ->> 'thumbnail_url', thumbnail_url)
  where id = p_tip_id;

  delete from public.tip_translations
  where tip_id = p_tip_id and locale = any (p_removed_locales);

  insert into public.tip_translations (
    tip_id, locale, title, achievement, keys, common_error, practice
  )
  select
    p_tip_id,
    item.locale,
    item.title,
    item.achievement,
    array(
      select element.value
      from jsonb_array_elements_text(coalesce(item.keys, '[]'::jsonb))
        with ordinality as element (value, position)
      order by element.position
    ),
    item.common_error,
    item.practice
  from jsonb_to_recordset(p_translations) as item (
    locale text,
    title text,
    achievement text,
    keys jsonb,
    common_error text,
    practice text
  )
  on conflict (tip_id, locale) do update set
    title = excluded.title,
    achievement = excluded.achievement,
    keys = excluded.keys,
    common_error = excluded.common_error,
    practice = excluded.practice;

  -- Sin español no sale en la lectura pública (`public_tips`).
  if new_status = 'published' and not exists (
    select 1 from public.tip_translations
    where tip_id = p_tip_id and locale = 'es'
  ) then
    raise exception 'tips_published_spanish_check: un tip publicado necesita título en español'
      using errcode = '23514';
  end if;

  return jsonb_build_object(
    'before', previous,
    'after', public.tip_snapshot(p_tip_id)
  );
end;
$$;

comment on function public.save_tip(
  uuid, text, public.tip_fundamental, public.tip_level, text, jsonb,
  timestamptz, jsonb, text[], boolean, jsonb
) is
  'Guarda un tip y sus textos y, si se pide, lo publica o programa. Solo un admin.';

revoke all on function public.tip_snapshot(uuid) from public, anon;
grant execute on function public.tip_snapshot(uuid) to authenticated;
-- Sin `service_role`: editar exige un admin con sesión.
revoke all on function public.save_tip(
  uuid, text, public.tip_fundamental, public.tip_level, text, jsonb,
  timestamptz, jsonb, text[], boolean, jsonb
) from public, anon, service_role;
grant execute on function public.save_tip(
  uuid, text, public.tip_fundamental, public.tip_level, text, jsonb,
  timestamptz, jsonb, text[], boolean, jsonb
) to authenticated;

-- ---------------------------------------------------------------------------
-- set_featured_tip: ahora dice cuál era el destacado
-- ---------------------------------------------------------------------------

drop function public.set_featured_tip(uuid);

-- Quita el destacado al que lo tenga y se lo pone al tip pedido. Devuelve el
-- que lo era (el mismo, si ya lo tenía) o nulo. `security invoker`: a quien no
-- puede escribir no se le actualiza ninguna fila y recibe el mismo rechazo que
-- un id que no existe, que revierte lo ya quitado. El candado pone en fila dos
-- cambios simultáneos.
create function public.set_featured_tip(p_tip_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  previous_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('public.tips.featured')
  );
  select id into previous_id from public.tips where is_featured;
  update public.tips set is_featured = false
  where is_featured and id <> p_tip_id;
  update public.tips set is_featured = true where id = p_tip_id;
  if not found then
    raise exception 'el tip % no existe', p_tip_id using errcode = 'P0002';
  end if;
  return previous_id;
end;
$$;

comment on function public.set_featured_tip(uuid) is
  'Destaca un tip y deja de destacar al anterior, que devuelve. Solo lo logra quien puede editar tips.';

revoke all on function public.set_featured_tip(uuid) from public, anon;
grant execute on function public.set_featured_tip(uuid)
  to authenticated, service_role;
