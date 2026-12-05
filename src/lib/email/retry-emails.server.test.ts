import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createFakeEmailRetryStore,
  type FakeRetryRow,
} from "~/testing/fake-email-retry-store";

import type { DeliveryResult, OutgoingEmail } from "./email-transport";
import {
  EMAILS_PER_RUN,
  retryDueEmails,
  type RetryDependencies,
} from "./retry-emails.server";
import { renderSampleEmail } from "./templates.server";

const NOW = new Date("2026-12-05T15:00:00.000Z");
const DAY_MS = 86_400_000;
const SITE_ORIGIN = "https://sitio-de-prueba.volleytip.test";
const SENT: DeliveryResult = { ok: true, providerId: "re-1" };

let delivered: OutgoingEmail[];

function buildRow(overrides: Partial<FakeRetryRow> = {}): FakeRetryRow {
  return {
    id: "fila-1",
    template: "sample",
    to: "ana@volleytip.com",
    locale: "es",
    data: { name: "Ana" },
    status: "queued",
    attempts: 1,
    generation: 0,
    lastError: "sin red",
    nextAttemptAt: new Date(NOW.getTime() - 1_000),
    retryBlocked: false,
    createdAt: NOW,
    ...overrides,
  };
}

function buildRows(count: number): FakeRetryRow[] {
  return Array.from({ length: count }, (_, index) =>
    buildRow({ id: `fila-${String(index + 1)}` }),
  );
}

function setUp(
  rows: readonly FakeRetryRow[],
  result: DeliveryResult = SENT,
): {
  readonly store: ReturnType<typeof createFakeEmailRetryStore>;
  readonly dependencies: RetryDependencies;
} {
  const store = createFakeEmailRetryStore(rows, () => NOW);
  const dependencies: RetryDependencies = {
    store,
    transport: {
      deliver(email) {
        delivered.push(email);
        return Promise.resolve(result);
      },
    },
    now: () => NOW,
    siteOrigin: SITE_ORIGIN,
  };
  return { store, dependencies };
}

beforeEach(() => {
  delivered = [];
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reintentos: envío", () => {
  it("vuelve a enviar lo que ya venció y suma un intento", async () => {
    const { store, dependencies } = setUp([buildRow()]);

    const summary = await retryDueEmails(dependencies);

    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toMatchObject({
      to: "ana@volleytip.com",
      idempotencyKey: "fila-1",
    });
    expect(store.row("fila-1")).toMatchObject({
      status: "sent",
      attempts: 2,
      lastError: null,
      nextAttemptAt: null,
    });
    expect(summary).toEqual({ claimed: 1, sent: 1, requeued: 0, failed: 0 });
  });

  it("tras un reintento a mano estrena llave, para que sí salga", async () => {
    const { dependencies } = setUp([buildRow({ generation: 2 })]);

    await retryDueEmails(dependencies);

    expect(delivered[0]?.idempotencyKey).toBe("fila-1:2");
  });

  it("no toca lo que todavía no vence", async () => {
    const later = new Date(NOW.getTime() + 1_000);
    const { dependencies } = setUp([buildRow({ nextAttemptAt: later })]);

    await retryDueEmails(dependencies);

    expect(delivered).toEqual([]);
  });

  it("sale con la plantilla de ahora, en su idioma y con los datos guardados", async () => {
    const { dependencies } = setUp([
      buildRow({ locale: "en", data: { name: "Zoe" } }),
    ]);

    await retryDueEmails(dependencies);

    const current = renderSampleEmail("sample", {
      language: "en",
      siteOrigin: SITE_ORIGIN,
    });
    expect(delivered[0]?.subject).toBe(current.subject);
    expect(delivered[0]?.text).toContain("Zoe");
  });

  it("un fallo pasajero vuelve a la cola con su próxima fecha", async () => {
    const { store, dependencies } = setUp([buildRow()], {
      ok: false,
      kind: "transient",
      error: "Resend caído",
    });

    const summary = await retryDueEmails(dependencies);

    expect(store.row("fila-1")).toMatchObject({
      status: "queued",
      attempts: 2,
      lastError: "Resend caído",
      nextAttemptAt: new Date("2026-12-05T15:15:00.000Z"),
    });
    expect(summary).toMatchObject({ requeued: 1, failed: 0 });
  });

  it("el quinto fallo deja la fila fallida con el último error", async () => {
    const { store, dependencies } = setUp([buildRow({ attempts: 4 })], {
      ok: false,
      kind: "transient",
      error: "último",
    });

    await retryDueEmails(dependencies);
    await retryDueEmails(dependencies);

    expect(delivered).toHaveLength(1);
    expect(store.row("fila-1")).toMatchObject({
      status: "failed",
      attempts: 5,
      lastError: "último",
      nextAttemptAt: null,
    });
  });
});

describe("reintentos: clasificación", () => {
  it.each([
    ["una plantilla que ya no existe", { template: "retirada" }],
    ["sin los datos de la plantilla", { data: null }],
    ["con datos que la plantilla no sabe armar", { data: {} }],
  ])("%s queda fallida de una vez y no sale", async (_case, changes) => {
    const { store, dependencies } = setUp([buildRow(changes)]);

    const summary = await retryDueEmails(dependencies);

    expect(delivered).toEqual([]);
    expect(store.row("fila-1")).toMatchObject({
      status: "failed",
      nextAttemptAt: null,
    });
    expect(summary).toMatchObject({ failed: 1 });
  });
});

describe("reintentos: cuota", () => {
  it("deja todo para mañana sin gastar intentos ni insistir", async () => {
    const { store, dependencies } = setUp(buildRows(3), {
      ok: false,
      kind: "quota",
      error: "Se acabó la cuota",
    });

    const summary = await retryDueEmails(dependencies);

    expect(delivered).toHaveLength(1);
    for (const id of ["fila-1", "fila-2", "fila-3"]) {
      expect(store.row(id)).toMatchObject({
        status: "queued",
        attempts: 1,
        lastError: "Se acabó la cuota",
        nextAttemptAt: new Date("2026-12-06T00:05:00.000Z"),
      });
    }
    expect(summary).toMatchObject({ claimed: 3, requeued: 3 });
  });
});

describe("reintentos: concurrencia", () => {
  it("dos corridas a la vez envían cada correo una vez", async () => {
    const { dependencies } = setUp(buildRows(3));

    await Promise.all([
      retryDueEmails(dependencies),
      retryDueEmails(dependencies),
    ]);

    expect(delivered.map((email) => email.idempotencyKey)).toEqual([
      "fila-1",
      "fila-2",
      "fila-3",
    ]);
  });

  it("si una fila no se puede anotar, sigue con las demás", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, dependencies } = setUp(buildRows(2));
    vi.spyOn(store, "markSent").mockRejectedValueOnce(new Error("sin base"));

    await retryDueEmails(dependencies);

    expect(delivered).toHaveLength(2);
    expect(report).toHaveBeenCalledOnce();
  });
});

describe("reintentos: excluidos", () => {
  it.each([
    ["rebotado", { status: "bounced" as const, retryBlocked: true }],
    ["marcado como spam", { status: "complained" as const }],
    ["en cola pero bloqueado", { retryBlocked: true }],
  ])("un correo %s no se toca", async (_case, changes) => {
    const row = buildRow(changes);
    const { store, dependencies } = setUp([row]);

    await retryDueEmails(dependencies);

    expect(delivered).toEqual([]);
    expect(store.row("fila-1")).toEqual(row);
  });
});

describe("reintentos: tope por corrida", () => {
  it("procesa hasta el tope y deja el resto para la siguiente", async () => {
    const { dependencies } = setUp(buildRows(EMAILS_PER_RUN + 2));

    const first = await retryDueEmails(dependencies);
    const second = await retryDueEmails(dependencies);

    expect(first.claimed).toBe(EMAILS_PER_RUN);
    expect(second.claimed).toBe(2);
  });
});

describe("reintentos: limpieza", () => {
  it("a los 90 días borra los datos de plantilla y deja la fila", async () => {
    const old = buildRow({
      status: "sent",
      createdAt: new Date(NOW.getTime() - 90 * DAY_MS - 1),
    });
    const recent = buildRow({
      id: "fila-2",
      status: "sent",
      createdAt: new Date(NOW.getTime() - 89 * DAY_MS),
    });
    const { store, dependencies } = setUp([old, recent]);

    await retryDueEmails(dependencies);

    expect(store.row("fila-1")).toEqual({ ...old, data: null });
    expect(store.row("fila-2")).toEqual(recent);
  });
});
