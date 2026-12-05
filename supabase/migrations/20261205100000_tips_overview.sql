-- Lo que la home muestra de los tips: cuántos publicados hay por fundamento y
-- el último video. Va en una función para que sea una sola consulta agrupada
-- por petición: la API no agrupa.

-- Lee de `public_tips`, así que borradores, retirados y programados no
-- cuentan. El último sigue la misma regla del listado (`readLatestTip`): el
-- destacado y, si no hay, el más reciente.
create function public.public_tips_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'counts', (
      select coalesce(
        jsonb_object_agg(grouped.fundamental, grouped.total),
        '{}'::jsonb
      )
      from (
        select tip.fundamental, count(*) as total
        from public.public_tips as tip
        group by tip.fundamental
      ) as grouped
    ),
    'latest', (
      select to_jsonb(tip)
      from public.public_tips as tip
      order by tip.is_featured desc, tip.published_at desc, tip.id
      limit 1
    )
  )
$$;

comment on function public.public_tips_overview() is
  'Cuántos tips públicos hay por fundamento (`counts`, sin los que van en cero) y el último video (`latest`, una fila de `public_tips` o null).';

revoke all on function public.public_tips_overview() from public;
grant execute on function public.public_tips_overview()
  to anon, authenticated, service_role;
