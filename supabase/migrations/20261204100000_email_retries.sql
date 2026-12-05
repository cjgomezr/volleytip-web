-- Reintento de los envíos fallidos (FR-069). Ticket #166.
-- PRD: docs/prd/w11a-correos-base.md, RF-4 y decisiones 1 y 12.
-- Modelo: docs/modelo-de-datos.md, secciones 11 y 14.

alter table public.email_log
  -- Cuándo toca volver a intentarlo. Solo cuenta con el estado en cola.
  add column next_attempt_at timestamptz,
  -- Cuántas veces se devolvió a mano a la cola. Cambia la llave que se le
  -- manda a Resend: con la de antes contestaría sin volver a enviar.
  add column delivery_generation integer not null default 0;

-- Una fila nueva nace con fecha: si quien la creó muere antes de enviarla, la
-- recoge la tarea. El valor por defecto va aparte para no tocar las viejas.
alter table public.email_log
  alter column next_attempt_at set default now() + interval '5 minutes';

create index email_log_next_attempt_at_idx
  on public.email_log (next_attempt_at)
  where status = 'queued' and not retry_blocked;

-- Toma los envíos que ya vencieron. Cada uno queda apartado durante el plazo:
-- otra corrida no lo ve, y si esta muere vuelve a salir al vencer.
create function public.claim_due_emails(
  p_limit integer,
  p_lease_seconds integer
)
returns table (
  id uuid,
  template text,
  to_email text,
  locale text,
  template_data jsonb,
  attempts integer,
  delivery_generation integer
)
language sql
set search_path = ''
as $$
  with due as (
    select e.id
    from public.email_log as e
    where e.status = 'queued'
      and not e.retry_blocked
      and e.next_attempt_at <= now()
    order by e.next_attempt_at
    limit p_limit
    for update skip locked
  )
  update public.email_log as e
  set next_attempt_at = now() + make_interval(secs => p_lease_seconds)
  from due
  where e.id = due.id
  returning e.id, e.template, e.to_email, e.locale, e.template_data,
    e.attempts, e.delivery_generation;
$$;

revoke all on function public.claim_due_emails(integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_due_emails(integer, integer)
  to service_role;

-- Devuelve un envío fallido a la cola con los intentos en cero. No toca los
-- rebotados, los de spam ni los que ya no tienen datos para armarse.
create function public.requeue_email(p_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.email_log
  set status = 'queued',
    attempts = 0,
    next_attempt_at = now(),
    delivery_generation = delivery_generation + 1,
    provider_id = null,
    sent_at = null,
    delivery_at = null,
    delivery_reason = null
  where id = p_id
    and status = 'failed'
    and not retry_blocked
    and template_data is not null;
  return found;
end;
$$;

revoke all on function public.requeue_email(uuid)
  from public, anon, authenticated;
grant execute on function public.requeue_email(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- La tarea programada
-- ---------------------------------------------------------------------------

create extension if not exists pg_net with schema extensions;

-- Llama a la ruta del sitio. La dirección y el secreto viven en Vault, nunca
-- aquí (ver docs/entornos.md). Sin alguno de los dos no pide nada.
create function public.call_email_retry_task()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'email_task_url';
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'email_task_secret';

  if v_url is null or v_secret is null then
    raise warning 'Faltan email_task_url o email_task_secret en Vault';
    return;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    -- Una corrida llena tarda hasta unos 160 segundos, no los 5 por defecto.
    timeout_milliseconds := 180000
  );
end;
$$;

-- Programa la tarea cada cinco minutos solo donde Vault tiene los dos
-- valores: así en local no queda ninguna. En cada entorno alojado se corre
-- una vez, después de guardarlos.
create function public.sync_email_retry_schedule()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_is_configured boolean;
begin
  select count(*) = 2 into v_is_configured
  from vault.decrypted_secrets
  where name in ('email_task_url', 'email_task_secret');

  if v_is_configured then
    -- Con el mismo nombre reemplaza la tarea en vez de duplicarla.
    perform cron.schedule(
      'retry-queued-emails',
      '*/5 * * * *',
      'select public.call_email_retry_task()'
    );
  elsif exists (
    select 1 from cron.job where jobname = 'retry-queued-emails'
  ) then
    perform cron.unschedule('retry-queued-emails');
  end if;
end;
$$;

revoke all on function public.call_email_retry_task()
  from public, anon, authenticated, service_role;
revoke all on function public.sync_email_retry_schedule()
  from public, anon, authenticated, service_role;

-- Un proyecto que ya tenía los valores queda programado al migrar.
select public.sync_email_retry_schedule();
