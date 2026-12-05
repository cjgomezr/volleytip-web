import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { createEmailRetryStore } from "~/lib/email/email-retry-store.server";
import type { TypedSupabaseClient } from "~/lib/supabase/typed-client";
import {
  connectToLocalDatabase,
  runAs,
  takeOnlyRow,
  type Database,
  type Session,
  type Transaction,
} from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import { createLocalServiceClient } from "~/testing/local-supabase.server";

const ANONYMOUS: Session = { kind: "anonymous" };
const SERVICE: Session = { kind: "service" };
const PERMISSION_DENIED = /permission denied/i;
const TEST_DOMAIN = "prueba-reintentos.test";
const LEASE_SECONDS = 600;
// Más que las filas vencidas que pueda haber: la prueba filtra las suyas.
const CLAIM_ALL = 1_000;
const DAY_MS = 86_400_000;
const JOB = "retry-queued-emails";
const ROLLBACK = new Error("deshacer");

interface SeedOptions {
  readonly status?: string;
  readonly retryBlocked?: boolean;
  /** Minutos desde ahora; negativo es el pasado. */
  readonly dueInMinutes?: number;
  readonly createdDaysAgo?: number;
}

interface Row {
  readonly status: string;
  readonly attempts: number;
  readonly provider_id: string | null;
  readonly next_attempt_at: Date | null;
  readonly template_data: unknown;
}

let database: Database;
let other: Database;
let service: TypedSupabaseClient;

async function seed({
  status = "queued",
  retryBlocked = false,
  dueInMinutes = -1,
  createdDaysAgo = 0,
}: SeedOptions = {}): Promise<string> {
  const id = randomUUID();
  await database`
    insert into public.email_log (
      id, idempotency_key, template, to_email, locale, template_data, status,
      attempts, retry_blocked, next_attempt_at, created_at
    ) values (
      ${id}, ${id}, 'sample', ${`${id}@${TEST_DOMAIN}`}, 'es',
      ${database.json({ name: "Ana" })}, ${status}, 1, ${retryBlocked},
      now() + make_interval(mins => ${dueInMinutes}::int),
      now() - make_interval(days => ${createdDaysAgo}::int)
    )
  `;
  return id;
}

async function readRow(id: string): Promise<Row> {
  const rows = await database<Row[]>`
    select status, attempts, provider_id, next_attempt_at, template_data
    from public.email_log where id = ${id}
  `;
  return takeOnlyRow(rows, "email_log");
}

async function claimIds(
  transaction: Transaction,
  limit: number = CLAIM_ALL,
): Promise<string[]> {
  const rows = await transaction<{ id: string }[]>`
    select id from public.claim_due_emails(${limit}, ${LEASE_SECONDS})
  `;
  return rows.map((row) => row.id);
}

function claim(limit?: number): Promise<string[]> {
  return runAs(database, SERVICE, (transaction) =>
    claimIds(transaction, limit),
  );
}

/** Prueba dentro de una transacción que se deshace: no deja secretos ni
 * tareas en la base local. */
async function inRollback(
  work: (transaction: Transaction) => Promise<void>,
): Promise<void> {
  await expect(
    database.begin(async (transaction) => {
      await work(transaction);
      throw ROLLBACK;
    }),
  ).rejects.toBe(ROLLBACK);
}

function readSchedules(
  transaction: Transaction,
): Promise<{ schedule: string; command: string }[]> {
  return transaction<{ schedule: string; command: string }[]>`
    select schedule, command from cron.job where jobname = ${JOB}
  `;
}

describeIntegration("reintentos: bloqueo de fila", () => {
  beforeAll(() => {
    database = connectToLocalDatabase();
    other = connectToLocalDatabase();
    service = createLocalServiceClient();
  });

  afterEach(async () => {
    await database`
      delete from public.email_log where to_email like ${`%@${TEST_DOMAIN}`}
    `;
  });

  afterAll(async () => {
    await other.end();
    await database.end();
  });

  it("dos conexiones no toman la misma fila", async () => {
    const id = await seed();
    let second: string[] = [];

    // La primera transacción sigue abierta mientras la segunda pide.
    const first = await runAs(database, SERVICE, async (transaction) => {
      const taken = await claimIds(transaction);
      second = await runAs(other, SERVICE, (inner) => claimIds(inner));
      return taken;
    });

    expect(first).toContain(id);
    expect(second).not.toContain(id);
  });

  it("una fila tomada no se vuelve a entregar mientras dura su plazo", async () => {
    const id = await seed();

    await claim();
    const again = await claim();

    expect(again).not.toContain(id);
    expect((await readRow(id)).next_attempt_at?.getTime()).toBeGreaterThan(
      Date.now(),
    );
  });

  it.each<[string, SeedOptions]>([
    ["que todavía no vence", { dueInMinutes: 60 }],
    ["fallida", { status: "failed" }],
    ["enviada y luego rebotada", { status: "bounced", retryBlocked: true }],
    ["marcada como spam", { status: "complained", retryBlocked: true }],
    ["en cola pero bloqueada", { retryBlocked: true }],
  ])("no entrega una fila %s", async (_case, options) => {
    const id = await seed(options);

    expect(await claim()).not.toContain(id);
  });

  it("entrega hasta el tope, primero lo que venció antes", async () => {
    // Muy atrás para ir delante de las filas de otras pruebas.
    const oldest = await seed({ dueInMinutes: -100_000 });
    const next = await seed({ dueInMinutes: -90_000 });
    const last = await seed({ dueInMinutes: -80_000 });

    const taken = await claim(2);

    expect(taken.sort()).toEqual([oldest, next].sort());
    expect(await claim()).toContain(last);
  });

  it("una sesión sin llave de servicio no puede tomar filas", async () => {
    await expect(
      runAs(database, ANONYMOUS, (transaction) => claimIds(transaction)),
    ).rejects.toThrow(PERMISSION_DENIED);
  });

  it("una fila nueva en cola nace con fecha, por si nadie la envía", async () => {
    const id = randomUUID();

    await database`
      insert into public.email_log
        (id, idempotency_key, template, to_email, locale)
      values (${id}, ${id}, 'sample', ${`${id}@${TEST_DOMAIN}`}, 'es')
    `;

    expect((await readRow(id)).next_attempt_at?.getTime()).toBeGreaterThan(
      Date.now(),
    );
  });

  it("el almacén entrega la fila con lo que hace falta para armarla", async () => {
    const id = await seed({ dueInMinutes: -100_000 });

    const [email] = await createEmailRetryStore(service).claimDue({
      limit: 1,
      leaseSeconds: LEASE_SECONDS,
    });

    expect(email).toEqual({
      id,
      template: "sample",
      to: `${id}@${TEST_DOMAIN}`,
      locale: "es",
      data: { name: "Ana" },
      attempts: 1,
      generation: 0,
    });
  });

  it("borra los datos de lo que pasa de 90 días y deja la fila", async () => {
    const old = await seed({ status: "failed", createdDaysAgo: 91 });
    const recent = await seed({ status: "failed", createdDaysAgo: 89 });

    await createEmailRetryStore(service).purgeTemplateData(
      new Date(Date.now() - 90 * DAY_MS),
    );

    expect(await readRow(old)).toMatchObject({
      status: "failed",
      template_data: null,
    });
    expect((await readRow(recent)).template_data).toEqual({ name: "Ana" });
  });

  it("devuelve un envío fallido a la cola con los intentos en cero", async () => {
    const id = await seed({ status: "failed" });
    await database`
      update public.email_log set attempts = 5, provider_id = ${id}
      where id = ${id}
    `;

    const requeued = await createEmailRetryStore(service).requeue(id);

    expect(requeued).toBe(true);
    expect(await readRow(id)).toMatchObject({
      status: "queued",
      attempts: 0,
      provider_id: null,
    });
    const rows = await database<{ delivery_generation: number }[]>`
      select delivery_generation from public.email_log where id = ${id}
    `;
    expect(rows).toEqual([{ delivery_generation: 1 }]);
  });

  it.each<[string, SeedOptions]>([
    ["en cola", {}],
    ["rebotado", { status: "bounced", retryBlocked: true }],
    ["fallido pero bloqueado", { status: "failed", retryBlocked: true }],
  ])("no devuelve a la cola un envío %s", async (_case, options) => {
    const id = await seed(options);
    const before = await readRow(id);

    const requeued = await createEmailRetryStore(service).requeue(id);

    expect(requeued).toBe(false);
    expect(await readRow(id)).toEqual(before);
  });
});

describeIntegration("reintentos: tarea programada", () => {
  beforeAll(() => {
    database = connectToLocalDatabase();
  });

  afterAll(async () => {
    await database.end();
  });

  it("en local no hay tarea programada", async () => {
    await inRollback(async (transaction) => {
      await transaction`select public.sync_email_retry_schedule()`;

      expect(await readSchedules(transaction)).toEqual([]);
    });
  });

  it("con la dirección y el secreto en Vault llama cada cinco minutos", async () => {
    await inRollback(async (transaction) => {
      await transaction`
        select vault.create_secret('https://sitio.test/tareas/correos', 'email_task_url')
      `;
      await transaction`
        select vault.create_secret('secreto-de-prueba', 'email_task_secret')
      `;

      await transaction`select public.sync_email_retry_schedule()`;
      await transaction`select public.call_email_retry_task()`;

      expect(await readSchedules(transaction)).toEqual([
        {
          schedule: "*/5 * * * *",
          command: "select public.call_email_retry_task()",
        },
      ]);
      const requests = await transaction<
        { url: string; headers: Record<string, string> }[]
      >`select url, headers from net.http_request_queue`;
      expect(requests).toEqual([
        expect.objectContaining({
          url: "https://sitio.test/tareas/correos",
          headers: expect.objectContaining({
            Authorization: "Bearer secreto-de-prueba",
          }),
        }),
      ]);
    });
  });
});
