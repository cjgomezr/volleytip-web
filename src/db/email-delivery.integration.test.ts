import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { createDeliveryEvents } from "~/lib/email/delivery-events.server";
import { createEmailLog } from "~/lib/email/email-log.server";
import { receiveResendEvent } from "~/lib/email/receive-resend-event.server";
import type { TypedSupabaseClient } from "~/lib/supabase/typed-client";
import {
  connectToLocalDatabase,
  createTestUser,
  deleteTestUsers,
  runAs,
  takeOnlyRow,
  type Database,
  type Session,
} from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import { createLocalServiceClient } from "~/testing/local-supabase.server";
import {
  buildResendEvent,
  buildSignedRequest,
  EVENT_TIME,
  TEST_WEBHOOK_SECRET,
  type SigningOptions,
} from "~/testing/signed-resend-event";

const TEST_DOMAIN = "prueba-avisos.test";
const EVENT_PREFIX = "msg_prueba_";
const LATER = "2026-12-03T16:00:00.000Z";
const PERMISSION_DENIED = /permission denied|row-level security/i;
const ANONYMOUS: Session = { kind: "anonymous" };
const DETAILS = {
  bounce: { type: "Permanent", subType: "General", message: "no existe" },
  failed: { reason: "reached_daily_quota" },
};

let database: Database;
let service: TypedSupabaseClient;

interface Row {
  readonly status: string;
  readonly delivery_at: Date | null;
  readonly delivery_reason: string | null;
  readonly retry_blocked: boolean;
  readonly updated_at: Date;
}

interface SentEmail {
  readonly to: string;
  readonly providerId: string;
}

async function seedSentEmail(): Promise<SentEmail> {
  const log = createEmailLog(service);
  const to = `${randomUUID()}@${TEST_DOMAIN}`;
  const providerId = randomUUID();
  const { record } = await log.queue({
    idempotencyKey: randomUUID(),
    template: "sample",
    to,
    language: "es",
    data: {},
    related: null,
  });
  await log.markSent(record, { providerId, sentAt: new Date() });
  return { to, providerId };
}

async function readRow({ to }: SentEmail): Promise<Row> {
  return takeOnlyRow(
    await database<Row[]>`
      select status, delivery_at, delivery_reason, retry_blocked, updated_at
      from public.email_log where to_email = ${to}
    `,
    "email_log",
  );
}

function buildEventId(): string {
  return `${EVENT_PREFIX}${randomUUID()}`;
}

function receive(
  event: unknown,
  options: SigningOptions = {},
): Promise<Response> {
  return receiveResendEvent(
    buildSignedRequest(event, { eventId: buildEventId(), ...options }),
    { secret: TEST_WEBHOOK_SECRET, events: createDeliveryEvents(service) },
  );
}

function notify(email: SentEmail, type: string): Promise<Response> {
  return receive(buildResendEvent(type, email.providerId, DETAILS));
}

async function countEvents(eventId: string): Promise<number> {
  const rows = await database`
    select 1 from public.resend_events where event_id = ${eventId}
  `;
  return rows.length;
}

beforeAll(() => {
  database = connectToLocalDatabase();
  service = createLocalServiceClient();
});

afterEach(async () => {
  await database`
    delete from public.email_log where to_email like ${"%@" + TEST_DOMAIN}
  `;
  await database`
    delete from public.resend_events where event_id like ${EVENT_PREFIX + "%"}
  `;
});

afterAll(async () => {
  await deleteTestUsers(database);
  await database.end();
});

describeIntegration("avisos de Resend: estados", () => {
  it.each([
    ["email.delivered", "delivered", null],
    ["email.bounced", "bounced", "Permanent, General: no existe"],
    ["email.complained", "complained", null],
    ["email.delivery_delayed", "delayed", null],
    ["email.failed", "failed", "reached_daily_quota"],
  ])("%s deja la fila en %s", async (type, status, reason) => {
    const email = await seedSentEmail();

    const response = await notify(email, type);

    expect(response.status).toBe(200);
    expect(await readRow(email)).toMatchObject({
      status,
      delivery_at: new Date(EVENT_TIME),
      delivery_reason: reason,
    });
  });
});

describeIntegration("avisos de Resend: motivo y orden de estados", () => {
  it("pedir otra vez un envío rebotado devuelve el motivo", async () => {
    const email = await seedSentEmail();
    await notify(email, "email.bounced");
    const [row] = await database<{ idempotency_key: string }[]>`
      select idempotency_key from public.email_log where to_email = ${email.to}
    `;

    const { record } = await createEmailLog(service).queue({
      idempotencyKey: row?.idempotency_key ?? "",
      template: "sample",
      to: email.to,
      language: "es",
      data: {},
      related: null,
    });

    expect(record.lastError).toBe("Permanent, General: no existe");
  });

  it("todo estado del enum tiene su lugar en el orden", async () => {
    const unranked = await database`
      select status from unnest(enum_range(null::public.email_status)) as status
      where public.email_status_rank(status) is null
    `;

    expect(unranked).toHaveLength(0);
  });
});

describeIntegration("avisos de Resend: repetidos", () => {
  it("el mismo aviso dos veces cambia una sola vez", async () => {
    const email = await seedSentEmail();
    const eventId = buildEventId();
    const event = buildResendEvent("email.delivered", email.providerId);
    await receive(event, { eventId });
    const first = await readRow(email);

    const response = await receive(event, { eventId });

    expect(response.status).toBe(200);
    expect(await readRow(email)).toEqual(first);
    expect(await countEvents(eventId)).toBe(1);
  });

  it("dos entregas a la vez del mismo aviso dejan un solo registro", async () => {
    const email = await seedSentEmail();
    const eventId = buildEventId();
    const event = buildResendEvent("email.delivered", email.providerId);

    const responses = await Promise.all([
      receive(event, { eventId }),
      receive(event, { eventId }),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(await countEvents(eventId)).toBe(1);
  });
});

describeIntegration("avisos de Resend: orden", () => {
  it.each([
    ["email.delivered", "email.sent", "delivered"],
    ["email.delivered", "email.delivery_delayed", "delivered"],
    ["email.delivered", "email.failed", "delivered"],
    ["email.bounced", "email.delivered", "bounced"],
    ["email.complained", "email.delivered", "complained"],
    ["email.delivery_delayed", "email.delivered", "delivered"],
    ["email.delivered", "email.complained", "complained"],
  ])("%s seguido de %s queda en %s", async (first, second, status) => {
    const email = await seedSentEmail();
    await notify(email, first);

    await receive(buildResendEvent(second, email.providerId, DETAILS, LATER));

    expect((await readRow(email)).status).toBe(status);
  });
});

describeIntegration("avisos de Resend: desconocidos en la base", () => {
  it("un correo que el sitio no conoce responde bien y no crea filas", async () => {
    const eventId = buildEventId();
    const providerId = randomUUID();

    const response = await receive(
      buildResendEvent("email.delivered", providerId),
      { eventId },
    );

    expect(response.status).toBe(200);
    expect(await countEvents(eventId)).toBe(0);
    expect(
      await database`
        select 1 from public.email_log where provider_id = ${providerId}
      `,
    ).toHaveLength(0);
  });

  it("un tipo no manejado no cambia la fila", async () => {
    const email = await seedSentEmail();
    const before = await readRow(email);

    const response = await notify(email, "email.opened");

    expect(response.status).toBe(200);
    expect(await readRow(email)).toEqual(before);
  });
});

describeIntegration("avisos de Resend: no reintentar", () => {
  it.each(["email.bounced", "email.complained"])(
    "%s deja el correo fuera de los reintentos",
    async (type) => {
      const email = await seedSentEmail();

      await notify(email, type);

      expect((await readRow(email)).retry_blocked).toBe(true);
    },
  );

  it("queda marcado aunque el rebote llegue después de la queja", async () => {
    const email = await seedSentEmail();
    await notify(email, "email.complained");

    await notify(email, "email.bounced");

    expect(await readRow(email)).toMatchObject({
      status: "complained",
      retry_blocked: true,
    });
  });

  it("un entregado no queda marcado", async () => {
    const email = await seedSentEmail();

    await notify(email, "email.delivered");

    expect((await readRow(email)).retry_blocked).toBe(false);
  });
});

describeIntegration("avisos procesados: RLS", () => {
  const statements: readonly (readonly [string, string])[] = [
    ["leer", "select * from public.resend_events"],
    [
      "crear",
      "insert into public.resend_events (event_id, type, occurred_at) values ('x', 'x', now())",
    ],
    ["editar", "update public.resend_events set type = 'x'"],
    ["borrar", "delete from public.resend_events"],
    [
      "usar la función",
      "select public.record_email_event('x', 'x', 'x', 'sent', now(), '')",
    ],
  ];

  function attempt(session: Session, statement: string): Promise<unknown> {
    return runAs(database, session, (transaction) =>
      transaction.unsafe(statement),
    );
  }

  it.each(statements)(
    "un visitante sin sesión no puede %s",
    async (_action, statement) => {
      await expect(attempt(ANONYMOUS, statement)).rejects.toThrow(
        PERMISSION_DENIED,
      );
    },
  );

  it.each(statements)(
    "ni un admin con sesión puede %s",
    async (_action, statement) => {
      const admin = await createTestUser(database, { role: "admin" });

      await expect(
        attempt({ kind: "signedIn", userId: admin.id }, statement),
      ).rejects.toThrow(PERMISSION_DENIED);
    },
  );

  it("tiene RLS activado y ninguna política", async () => {
    const [table] = await database<{ has_rls: boolean }[]>`
      select relrowsecurity as has_rls from pg_class
      where oid = 'public.resend_events'::regclass
    `;
    const policies = await database`
      select 1 from pg_policies where tablename = 'resend_events'
    `;

    expect(table?.has_rls).toBe(true);
    expect(policies).toHaveLength(0);
  });
});
