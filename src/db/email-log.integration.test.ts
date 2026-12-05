import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import {
  createEmailLog,
  type NewEmailLogEntry,
} from "~/lib/email/email-log.server";
import { readLoggedEmails } from "~/lib/email/log-transport.server";
import { openEmailTransport } from "~/lib/email/open-email-transport.server";
import { sendEmail } from "~/lib/email/send-email.server";
import { loadActiveLanguages } from "~/lib/active-languages.server";
import { createAnonSupabaseClient } from "~/lib/supabase/anon-client.server";
import type { TypedSupabaseClient } from "~/lib/supabase/typed-client";
import {
  connectToLocalDatabase,
  createTestUser,
  deleteTestUsers,
  runAs,
  takeOnlyRow,
  type Database,
  type Session,
  type TestUser,
} from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import { createLocalServiceClient } from "~/testing/local-supabase.server";
import { readLocalSupabaseStatus } from "~/testing/local-supabase-status";
import { buildTestServerEnv } from "~/testing/test-server-env";

interface EmailRow {
  readonly id: string;
  readonly template: string;
  readonly to_email: string;
  readonly locale: string;
  readonly template_data: unknown;
  readonly related_entity: string | null;
  readonly related_id: string | null;
  readonly status: string;
  readonly provider_id: string | null;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly sent_at: Date | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

const ANONYMOUS: Session = { kind: "anonymous" };
const SERVICE: Session = { kind: "service" };
const REJECTED = {
  error: "rechazado",
  nextAttemptAt: null,
  countsAttempt: true,
} as const;
const PERMISSION_DENIED = /permission denied|row-level security/i;
// Los correos de prueba llevan este dominio para borrarlos sin tocar otros.
const TEST_DOMAIN = "prueba-email-log.test";

let database: Database;
let service: TypedSupabaseClient;

function signedInAs(user: TestUser): Session {
  return { kind: "signedIn", userId: user.id };
}

function buildEmail(): string {
  return `${randomUUID()}@${TEST_DOMAIN}`;
}

function buildEntry(
  overrides: Partial<NewEmailLogEntry> = {},
): NewEmailLogEntry {
  return {
    idempotencyKey: randomUUID(),
    template: "sample",
    to: buildEmail(),
    language: "es",
    data: { name: "Ana" },
    related: null,
    ...overrides,
  };
}

function readRows(to: string): Promise<EmailRow[]> {
  return database<EmailRow[]>`
    select id, template, to_email, locale, template_data, related_entity,
      related_id, status, provider_id, attempts, last_error, sent_at,
      created_at, updated_at
    from public.email_log where to_email = ${to}
  `;
}

async function readRow(to: string): Promise<EmailRow> {
  return takeOnlyRow(await readRows(to), "email_log");
}

async function seed(): Promise<string> {
  const entry = buildEntry();
  await createEmailLog(service).queue(entry);
  return entry.to;
}

function insertAs(session: Session, to: string): Promise<unknown> {
  return runAs(
    database,
    session,
    (transaction) => transaction`
      insert into public.email_log (idempotency_key, template, to_email, locale)
      values (${randomUUID()}, 'sample', ${to}, 'es')
    `,
  );
}

function selectAs(session: Session, to: string): Promise<unknown[]> {
  return runAs(database, session, async (transaction) => [
    ...(await transaction`
      select id from public.email_log where to_email = ${to}
    `),
  ]);
}

function updateAs(session: Session, to: string): Promise<unknown> {
  return runAs(
    database,
    session,
    (transaction) => transaction`
      update public.email_log set last_error = 'cambiado'
      where to_email = ${to}
    `,
  );
}

function deleteAs(session: Session, to: string): Promise<unknown> {
  return runAs(
    database,
    session,
    (transaction) =>
      transaction`delete from public.email_log where to_email = ${to}`,
  );
}

function sendWithLocalDatabase(
  to: string,
  idempotencyKey?: string,
): ReturnType<typeof sendEmail> {
  const anon = createAnonSupabaseClient();
  return sendEmail(
    {
      template: "sample",
      data: { name: "Ana" },
      to,
      language: "es",
      idempotencyKey,
      related: { entity: "message", id: randomUUID() },
    },
    {
      log: createEmailLog(service),
      transport: openEmailTransport(buildTestServerEnv()),
      loadActiveLanguages: () => loadActiveLanguages(anon),
      now: () => new Date(),
      siteOrigin: buildTestServerEnv().siteOrigin,
    },
  );
}

beforeAll(() => {
  database = connectToLocalDatabase();
  service = createLocalServiceClient();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await database`
    delete from public.email_log where to_email like ${"%@" + TEST_DOMAIN}
  `;
});

afterAll(async () => {
  await deleteTestUsers(database);
  await database.end();
});

describeIntegration("email_log: envío contra la base", () => {
  it("deja la fila enviada, con todos sus datos y sus fechas", async () => {
    const to = buildEmail();

    const result = await sendWithLocalDatabase(to);

    const row = await readRow(to);
    expect(result).toEqual({ ok: true, status: "sent", emailLogId: row.id });
    expect(row).toMatchObject({
      template: "sample",
      locale: "es",
      template_data: { name: "Ana" },
      related_entity: "message",
      status: "sent",
      attempts: 1,
      last_error: null,
    });
    expect(row.related_id).not.toBeNull();
    expect(row.provider_id).not.toBeNull();
    expect(row.sent_at).toBeInstanceOf(Date);
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.updated_at.getTime()).toBeGreaterThanOrEqual(
      row.created_at.getTime(),
    );
  });

  it("dos pedidos a la vez con la misma llave dejan una fila y un correo", async () => {
    const to = buildEmail();
    const key = randomUUID();

    await Promise.all([
      sendWithLocalDatabase(to, key),
      sendWithLocalDatabase(to, key),
    ]);

    expect(await readRows(to)).toHaveLength(1);
    expect(readLoggedEmails().filter((email) => email.to === to)).toHaveLength(
      1,
    );
  });

  it("queue entrega la fila que ya tiene la llave", async () => {
    const log = createEmailLog(service);
    const entry = buildEntry();
    const first = await log.queue(entry);
    await log.markFailed(first.record, REJECTED);

    const second = await log.queue(entry);

    expect(second).toEqual({
      isNew: false,
      record: {
        id: first.record.id,
        template: entry.template,
        to: entry.to,
        status: "failed",
        attempts: 1,
        lastError: "rechazado",
      },
    });
  });

  it("la fila nace en cola y sin intentos", async () => {
    const entry = buildEntry();

    await createEmailLog(service).queue(entry);

    expect(await readRow(entry.to)).toMatchObject({
      status: "queued",
      attempts: 0,
      provider_id: null,
      sent_at: null,
    });
  });

  it("sin dependencias a mano, usa la base y el transporte del entorno", async () => {
    const to = buildEmail();
    vi.stubEnv(
      "SUPABASE_SERVICE_ROLE_KEY",
      readLocalSupabaseStatus().SECRET_KEY,
    );
    vi.stubEnv("SUPABASE_ANON_KEY", readLocalSupabaseStatus().PUBLISHABLE_KEY);
    vi.stubEnv("SUPABASE_URL", readLocalSupabaseStatus().API_URL);
    vi.resetModules();
    const server = await import("~/lib/email/send-email.server");

    const result = await server.sendEmail({
      template: "sample",
      data: { name: "Ana" },
      to,
      language: "es",
    });

    expect(result).toMatchObject({ ok: true, status: "sent" });
    expect((await readRow(to)).provider_id).toMatch(/^log-/);
  });

  it("guarda el error y suma un intento cuando falla", async () => {
    const log = createEmailLog(service);
    const entry = buildEntry();
    const { record } = await log.queue(entry);

    await log.markFailed(record, REJECTED);

    expect(await readRow(entry.to)).toMatchObject({
      status: "failed",
      attempts: 1,
      last_error: "rechazado",
      provider_id: null,
      sent_at: null,
    });
  });

  it("queue lanza cuando la base rechaza la fila", async () => {
    const entry = buildEntry({ language: "fr" as never });

    await expect(createEmailLog(service).queue(entry)).rejects.toThrow(
      /email_log/,
    );
  });

  it.each([
    ["con mayúsculas", `Ana@${TEST_DOMAIN}`],
    ["con espacios", ` ana@${TEST_DOMAIN}`],
    ["vacío", ""],
  ])("la base rechaza un destinatario %s", async (_case, to) => {
    await expect(insertAs(SERVICE, to)).rejects.toThrow(/check constraint/i);
  });

  it("tiene RLS activado e índices por llave, fecha y estado", async () => {
    const [table] = await database<{ has_rls: boolean }[]>`
      select relrowsecurity as has_rls from pg_class
      where oid = 'public.email_log'::regclass
    `;
    const indexes = await database<{ indexname: string }[]>`
      select indexname from pg_indexes
      where schemaname = 'public' and tablename = 'email_log'
    `;

    expect(table?.has_rls).toBe(true);
    expect(indexes.map(({ indexname }) => indexname)).toEqual(
      expect.arrayContaining([
        "email_log_idempotency_key_key",
        "email_log_created_at_idx",
        "email_log_status_created_at_idx",
      ]),
    );
  });
});

describeIntegration("email_log: RLS", () => {
  it("un visitante sin sesión no la lee ni la escribe", async () => {
    const to = await seed();

    await expect(selectAs(ANONYMOUS, to)).rejects.toThrow(PERMISSION_DENIED);
    await expect(insertAs(ANONYMOUS, buildEmail())).rejects.toThrow(
      PERMISSION_DENIED,
    );
    await expect(updateAs(ANONYMOUS, to)).rejects.toThrow(PERMISSION_DENIED);
    await expect(deleteAs(ANONYMOUS, to)).rejects.toThrow(PERMISSION_DENIED);
  });

  it("la API pública no la entrega sin sesión", async () => {
    await seed();

    const { data, error } = await createAnonSupabaseClient()
      .from("email_log")
      .select("id");

    expect(data).toBeNull();
    expect(error?.message).toMatch(PERMISSION_DENIED);
  });

  it.each([
    ["un comprador", { role: "buyer" }],
    ["un staff", { role: "staff" }],
    ["un admin desactivado", { role: "admin", isActive: false }],
  ] as const)("%s no la lee ni la escribe", async (_case, options) => {
    const to = await seed();
    const session = signedInAs(await createTestUser(database, options));

    expect(await selectAs(session, to)).toEqual([]);
    await expect(insertAs(session, buildEmail())).rejects.toThrow(
      PERMISSION_DENIED,
    );
    await expect(updateAs(session, to)).rejects.toThrow(PERMISSION_DENIED);
    await expect(deleteAs(session, to)).rejects.toThrow(PERMISSION_DENIED);
    expect((await readRow(to)).last_error).toBeNull();
  });

  it("un admin la lee y no la puede crear, editar ni borrar", async () => {
    const to = await seed();
    const admin = signedInAs(await createTestUser(database, { role: "admin" }));

    expect(await selectAs(admin, to)).toHaveLength(1);
    await expect(insertAs(admin, buildEmail())).rejects.toThrow(
      PERMISSION_DENIED,
    );
    await expect(updateAs(admin, to)).rejects.toThrow(PERMISSION_DENIED);
    await expect(deleteAs(admin, to)).rejects.toThrow(PERMISSION_DENIED);
    expect((await readRow(to)).last_error).toBeNull();
  });
});
