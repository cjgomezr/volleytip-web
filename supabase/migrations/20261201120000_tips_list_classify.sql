-- Clasificar y publicar un borrador desde la lista del panel (FR-060).
-- Ticket #156. PRD: docs/prd/w4-tips.md, RF-9.
--
-- La lista solo manda fundamento y nivel. Esta función toma lo demás de la
-- fila ya bloqueada y llama a `save_tip`: las reglas de guardar y publicar son
-- las del editor, y un guardado simultáneo no se pisa. Los textos no se tocan.
-- Devuelve lo mismo que `save_tip`, o nulo si el tip ya no es un borrador.
-- `security invoker`: las políticas de RLS siguen mandando.

create function public.classify_draft_tip(
  p_tip_id uuid,
  p_publish boolean,
  p_fundamental public.tip_fundamental default null,
  p_level public.tip_level default null,
  p_video jsonb default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  current_tip public.tips%rowtype;
begin
  if not public.is_admin() then
    raise exception 'solo un admin edita tips' using errcode = '42501';
  end if;
  select * into current_tip
  from public.tips where id = p_tip_id for update;
  if not found then
    raise exception 'el tip % no existe', p_tip_id using errcode = 'P0002';
  end if;
  if current_tip.status <> 'draft' then
    return null;
  end if;
  return public.save_tip(
    p_tip_id,
    current_tip.slug,
    p_fundamental,
    p_level,
    current_tip.tiktok_url,
    current_tip.promo,
    current_tip.published_at,
    '[]'::jsonb,
    '{}'::text[],
    p_publish,
    p_video
  );
end;
$$;

comment on function public.classify_draft_tip(
  uuid, boolean, public.tip_fundamental, public.tip_level, jsonb
) is
  'Pone fundamento y nivel a un borrador y, si se pide, lo publica, sin tocar sus textos. Nulo si ya no es un borrador. Solo un admin.';

-- Sin `service_role`: editar exige un admin con sesión.
revoke all on function public.classify_draft_tip(
  uuid, boolean, public.tip_fundamental, public.tip_level, jsonb
) from public, anon, service_role;
grant execute on function public.classify_draft_tip(
  uuid, boolean, public.tip_fundamental, public.tip_level, jsonb
) to authenticated;
