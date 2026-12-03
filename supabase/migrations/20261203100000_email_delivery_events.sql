-- Estado de entrega de cada correo, según los avisos de Resend (FR-069,
-- DR-005). Ticket #165. PRD: docs/prd/w11a-correos-base.md, RF-3.
-- Modelo: docs/modelo-de-datos.md, sección 11.

-- Un valor nuevo de un enum no se puede usar en la misma transacción que lo
-- crea. Por eso las funciones de abajo son plpgsql: su cuerpo se interpreta
-- cuando corren.
alter type public.email_status add value if not exists 'delayed';
alter type public.email_status add value if not exists 'delivered';
alter type public.email_status add value if not exists 'bounced';
alter type public.email_status add value if not exists 'complained';

alter table public.email_log
  -- Cuándo pasó lo que dice `status`, según Resend.
  add column delivery_at timestamptz,
  add column delivery_reason text,
  -- Rebotado o marcado como spam: insistir daña la reputación del dominio.
  add column retry_blocked boolean not null default false;

-- Cada aviso se busca por el identificador de Resend.
create index email_log_provider_id_idx on public.email_log (provider_id);

create table public.resend_events (
  -- La cabecera `svix-id`: los reintentos de un aviso la repiten.
  event_id text primary key,
  type text not null,
  occurred_at timestamptz not null,
  processed_at timestamptz not null default now()
);

comment on table public.resend_events is
  'scope: web. Avisos de Resend ya procesados, para que repetirlos no cambie nada (DR-005). Solo el servidor la usa.';

alter table public.resend_events enable row level security;

revoke all on table public.resend_events
  from public, anon, authenticated, service_role;
grant select, insert on table public.resend_events to service_role;

-- El orden de los estados. Un aviso solo cambia la fila si su estado va más
-- adelante: así uno que llega tarde no la hace retroceder.
create function public.email_status_rank(p_status public.email_status)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
begin
  return case p_status
    when 'queued' then 0
    when 'sent' then 1
    when 'delayed' then 2
    when 'failed' then 3
    when 'delivered' then 4
    when 'bounced' then 5
    when 'complained' then 6
  end;
end;
$$;

-- Anota un aviso y cambia el correo en una sola transacción. La fila del
-- correo queda bloqueada, así que dos entregas del mismo aviso pasan de a una.
create function public.record_email_event(
  p_event_id text,
  p_type text,
  p_provider_id text,
  p_status public.email_status,
  p_occurred_at timestamptz,
  -- Vacío cuando el aviso no trae motivo.
  p_reason text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_email_id uuid;
  v_status public.email_status;
begin
  select id, status into v_email_id, v_status
  from public.email_log
  where provider_id = p_provider_id
  for update;

  -- No se anota: si se reenvía desde Resend, se procesa entonces.
  if v_email_id is null then
    return 'unknown_email';
  end if;

  insert into public.resend_events (event_id, type, occurred_at)
  values (p_event_id, p_type, p_occurred_at)
  on conflict (event_id) do nothing;
  if not found then
    return 'duplicate';
  end if;

  if p_status in ('bounced', 'complained') then
    update public.email_log set retry_blocked = true where id = v_email_id;
  end if;

  if public.email_status_rank(p_status)
    <= public.email_status_rank(v_status) then
    return 'outdated';
  end if;

  update public.email_log
  set status = p_status,
    delivery_at = p_occurred_at,
    delivery_reason = nullif(p_reason, '')
  where id = v_email_id;
  return 'applied';
end;
$$;

revoke all on function public.email_status_rank(public.email_status)
  from public, anon, authenticated;
grant execute on function public.email_status_rank(public.email_status)
  to service_role;
revoke all on function public.record_email_event(
  text, text, text, public.email_status, timestamptz, text
) from public, anon, authenticated;
grant execute on function public.record_email_event(
  text, text, text, public.email_status, timestamptz, text
) to service_role;
