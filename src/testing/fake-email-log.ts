import type {
  EmailLog,
  EmailLogRecord,
  NewEmailLogEntry,
} from "~/lib/email/email-log.server";

/** Una fila de `email_log` tal como la deja la versión en memoria. */
export interface FakeEmailRow extends EmailLogRecord {
  readonly entry: NewEmailLogEntry;
  readonly providerId: string | null;
  readonly sentAt: Date | null;
  readonly nextAttemptAt: Date | null;
}

export interface FakeEmailLog extends EmailLog {
  readonly rows: () => readonly FakeEmailRow[];
}

/** `email_log` en memoria, con la misma regla de la base: una sola fila por
 * llave de idempotencia. La tabla de verdad se prueba en `src/db/`. */
export function createFakeEmailLog(): FakeEmailLog {
  const rows = new Map<string, FakeEmailRow>();

  function update(id: string, changes: Partial<FakeEmailRow>): void {
    for (const [key, row] of rows) {
      if (row.id === id) rows.set(key, { ...row, ...changes });
    }
  }

  return {
    rows: () => [...rows.values()],
    queue(entry) {
      const existing = rows.get(entry.idempotencyKey);
      if (existing !== undefined) {
        return Promise.resolve({ record: existing, isNew: false });
      }
      const row: FakeEmailRow = {
        id: `fila-${String(rows.size + 1)}`,
        template: entry.template,
        to: entry.to,
        status: "queued",
        attempts: 0,
        lastError: null,
        providerId: null,
        sentAt: null,
        nextAttemptAt: null,
        entry,
      };
      rows.set(entry.idempotencyKey, row);
      return Promise.resolve({ record: row, isNew: true });
    },
    markSent(record, { providerId, sentAt }) {
      const attempts = record.attempts + 1;
      update(record.id, { status: "sent", attempts, providerId, sentAt });
      return Promise.resolve();
    },
    markFailed(record, { error, nextAttemptAt, countsAttempt }) {
      update(record.id, {
        status: nextAttemptAt === null ? "failed" : "queued",
        attempts: record.attempts + (countsAttempt ? 1 : 0),
        lastError: error,
        nextAttemptAt,
      });
      return Promise.resolve();
    },
  };
}
