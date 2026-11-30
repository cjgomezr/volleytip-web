-- Registro de los correos que envía el sitio (FR-068, FR-069, DR-008).
-- Ticket #163. PRD: docs/prd/w11a-correos-base.md, RF-1.
-- Modelo: docs/modelo-de-datos.md, sección 11.

create type public.email_status as enum ('queued', 'sent', 'failed');

create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  -- La pone quien pide el envío: pedirlo dos veces deja una sola fila.
  idempotency_key text not null,
  template text not null,
  to_email text not null,
  locale text not null references public.languages (code),
  -- Para poder volver a armar el correo. Nulo cuando ya se borraron: los
  -- datos personales no se guardan para siempre.
  template_data jsonb default '{}'::jsonb,
  -- A qué se refiere el correo (un mensaje, un pedido), si a algo.
  related_entity text,
  related_id uuid,
  status public.email_status not null default 'queued',
  -- El identificador que devuelve Resend.
  provider_id text,
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_log_idempotency_key_key unique (idempotency_key),
  constraint email_log_idempotency_key_check
    check (btrim(idempotency_key) <> '' and char_length(idempotency_key) <= 256),
  constraint email_log_template_check
    check (template = btrim(template) and template <> ''),
  -- DR-008: el correo se guarda en minúsculas y sin espacios.
  constraint email_log_to_email_check
    check (to_email <> '' and to_email = lower(btrim(to_email))),
  constraint email_log_template_data_check
    check (jsonb_typeof(template_data) = 'object'),
  constraint email_log_related_check
    check (
      (related_entity is null) = (related_id is null)
      and btrim(related_entity) <> ''
    ),
  constraint email_log_attempts_check check (attempts >= 0),
  constraint email_log_sent_check
    check (status <> 'sent' or (provider_id is not null and sent_at is not null))
);

comment on table public.email_log is
  'scope: web. Un correo que el sitio intentó enviar (FR-069). Solo el servidor la escribe; solo un admin la lee. Guarda datos personales en template_data y to_email.';

-- La lista va de la más reciente a la más antigua, sola o filtrada por estado.
create index email_log_created_at_idx
  on public.email_log (created_at desc, id desc);
create index email_log_status_created_at_idx
  on public.email_log (status, created_at desc, id desc);

create trigger email_log_set_updated_at
  before update on public.email_log
  for each row
  execute function public.set_updated_at();

alter table public.email_log enable row level security;

-- Con sesión solo se lee, y la política solo le da filas a un admin. Ni el
-- servidor borra: la fila queda como constancia del envío.
revoke all on table public.email_log
  from public, anon, authenticated, service_role;
grant select on table public.email_log to authenticated;
grant select, insert, update on table public.email_log to service_role;

create policy email_log_select on public.email_log
  for select
  to authenticated
  using ((select public.is_admin()));
