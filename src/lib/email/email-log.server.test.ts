import { inspect } from "node:util";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createServiceSupabaseClient } from "~/lib/supabase/service-client.server";
import { buildTestServerEnv } from "~/testing/test-server-env";

import {
  createEmailLog,
  type EmailLog,
  type EmailLogRecord,
  type NewEmailLogEntry,
} from "./email-log.server";

const ENTRY: NewEmailLogEntry = {
  idempotencyKey: "llave-1",
  template: "sample",
  to: "ana@volleytip.com",
  language: "es",
  data: { name: "Dato Personal" },
  related: null,
};

const RECORD: EmailLogRecord = {
  id: "fila-1",
  template: "sample",
  to: "ana@volleytip.com",
  status: "queued",
  attempts: 0,
  lastError: null,
};

const SHORT_TIMEOUT_MS = 20;

function openLog(): EmailLog {
  const client = createServiceSupabaseClient(buildTestServerEnv());
  return createEmailLog(client, SHORT_TIMEOUT_MS);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("email_log: errores de la base", () => {
  it("el error no repite el destinatario ni los datos de la plantilla", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        Response.json(
          {
            code: "23514",
            message: "violates check constraint",
            details: `Failing row contains (${ENTRY.to}, Dato Personal).`,
            hint: null,
          },
          { status: 400 },
        ),
      ),
    );

    const failure: unknown = await openLog()
      .queue(ENTRY)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    const printed = inspect(failure, { depth: null });
    expect(printed).toContain("23514");
    expect(printed).not.toContain(ENTRY.to);
    expect(printed).not.toContain("Dato Personal");
  });

  it.each([
    ["queue", (log: EmailLog) => log.queue(ENTRY)],
    [
      "markSent",
      (log: EmailLog) =>
        log.markSent(RECORD, { providerId: "abc", sentAt: new Date() }),
    ],
    [
      "markFailed",
      (log: EmailLog) =>
        log.markFailed(RECORD, {
          error: "rechazado",
          nextAttemptAt: null,
          countsAttempt: true,
        }),
    ],
  ])("%s se rinde si la base no responde", async (_case, operate) => {
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("cortado", "AbortError"));
          });
        }),
    );

    await expect(operate(openLog())).rejects.toThrow(/email_log/);
  });

  it("también se rinde al leer la fila de una llave repetida", async () => {
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      if (init.method === "POST") {
        const duplicate = { code: "23505", message: "duplicate key" };
        return Promise.resolve(Response.json(duplicate, { status: 409 }));
      }
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(new DOMException("cortado", "AbortError"));
        });
      });
    });

    await expect(openLog().queue(ENTRY)).rejects.toThrow(/leer la fila/);
  });
});
