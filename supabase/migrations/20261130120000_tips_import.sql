-- Importar los videos de Bunny como tips en borrador (FR-017, AC-026).
-- Ticket #155. PRD: docs/prd/w4-tips.md, RF-8.
--
-- Las dos funciones son `security invoker`: las políticas de RLS siguen
-- mandando.

-- ---------------------------------------------------------------------------
-- list_imported_video_ids: los videos que ya son un tip
-- ---------------------------------------------------------------------------

-- Un arreglo en una sola respuesta: leer la tabla por la API la cortaría en su
-- máximo de filas.
create function public.list_imported_video_ids()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(tip.bunny_video_id), '[]'::jsonb)
  from public.tips as tip
  where tip.bunny_video_id is not null;
$$;

comment on function public.list_imported_video_ids() is
  'Los ids de los videos de Bunny que ya son un tip. A quien no es admin RLS solo le deja los de los públicos.';

revoke all on function public.list_imported_video_ids() from public, anon;
grant execute on function public.list_imported_video_ids()
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- import_tips: una tanda de borradores, en una sola operación
-- ---------------------------------------------------------------------------

-- `p_videos`: [{"bunny_video_id", "title", "slug", "orientation",
-- "duration_seconds", "thumbnail_url"}]. Crea un borrador por video, con su
-- título en español. Si la dirección ya es de otro tip, prueba con `-2`,
-- `-3`, como `create_tip`. Un video que ya es un tip no se toca: la regla
-- `tips_bunny_video_id_key` lo decide, sin leer antes. Devuelve
-- {"created": [{"id", "bunny_video_id"}], "existing": [bunny_video_id]}.
--
-- El candado pone en fila dos importaciones: sin él, dos tandas con los mismos
-- videos en distinto orden podrían esperarse la una a la otra para siempre.
create function public.import_tips(p_videos jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  video record;
  new_id uuid;
  new_slug text;
  suffix integer;
  created jsonb := '[]'::jsonb;
  existing jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'solo un admin importa tips' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('public.tips.import')
  );

  for video in
    select * from jsonb_to_recordset(p_videos) as item(
      bunny_video_id text,
      title text,
      slug text,
      orientation public.tip_orientation,
      duration_seconds integer,
      thumbnail_url text
    )
  loop
    new_slug := video.slug;
    suffix := 1;
    loop
      -- Sin decir cuál regla: el choque puede ser del video o de la dirección.
      insert into public.tips (
        slug, bunny_video_id, orientation, duration_seconds, thumbnail_url
      ) values (
        new_slug, video.bunny_video_id, video.orientation,
        video.duration_seconds, video.thumbnail_url
      )
      on conflict do nothing
      returning tips.id into new_id;

      if new_id is not null then
        insert into public.tip_translations (tip_id, locale, title)
        values (new_id, 'es', video.title);
        created := created || jsonb_build_object(
          'id', new_id, 'bunny_video_id', video.bunny_video_id
        );
        exit;
      end if;

      if exists (
        select 1 from public.tips
        where tips.bunny_video_id = video.bunny_video_id
      ) then
        existing := existing || to_jsonb(video.bunny_video_id);
        exit;
      end if;

      suffix := suffix + 1;
      new_slug := video.slug || '-' || suffix;
    end loop;
  end loop;

  return jsonb_build_object('created', created, 'existing', existing);
end;
$$;

comment on function public.import_tips(jsonb) is
  'Crea un tip en borrador por cada video de Bunny que todavía no lo es, todos o ninguno. Solo un admin.';

-- Sin `service_role`: importar exige un admin con sesión.
revoke all on function public.import_tips(jsonb)
  from public, anon, service_role;
grant execute on function public.import_tips(jsonb) to authenticated;
