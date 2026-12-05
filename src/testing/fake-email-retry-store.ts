import type {
  DueEmail,
  EmailRetryStore,
} from "~/lib/email/email-retry-store.server";
import type { EmailStatus } from "~/lib/email/email-log.server";
import type { FailurePlan } from "~/lib/email/retry-policy";

export interface FakeRetryRow {
  readonly id: string;
  readonly template: string;
  readonly to: string;
  readonly locale: string;
  readonly data: DueEmail["data"];
  readonly status: EmailStatus;
  readonly attempts: number;
  readonly generation: number;
  readonly lastError: string | null;
  readonly nextAttemptAt: Date | null;
  readonly retryBlocked: boolean;
  readonly createdAt: Date;
}

/** Las filas de `email_log` que toca la tarea, en memoria y con las reglas de
 * `claim_due_emails`. La función de verdad se prueba en `src/db/`. */
export function createFakeEmailRetryStore(
  initial: readonly FakeRetryRow[],
  now: () => Date,
): EmailRetryStore & { readonly row: (id: string) => FakeRetryRow } {
  const rows = new Map(initial.map((row) => [row.id, row]));

  function row(id: string): FakeRetryRow {
    const found = rows.get(id);
    if (found === undefined) throw new Error(`No hay fila ${id}`);
    return found;
  }

  function change(id: string, changes: Partial<FakeRetryRow>): void {
    rows.set(id, { ...row(id), ...changes });
  }

  function isDue({
    status,
    retryBlocked,
    nextAttemptAt,
  }: FakeRetryRow): boolean {
    return (
      status === "queued" &&
      !retryBlocked &&
      nextAttemptAt !== null &&
      nextAttemptAt <= now()
    );
  }

  return {
    row,
    claimDue({ limit, leaseSeconds }) {
      const due = [...rows.values()].filter(isDue).slice(0, limit);
      const leasedUntil = new Date(now().getTime() + leaseSeconds * 1_000);
      for (const { id } of due) change(id, { nextAttemptAt: leasedUntil });
      return Promise.resolve(due);
    },
    markSent({ id, attempts }) {
      change(id, {
        status: "sent",
        attempts: attempts + 1,
        lastError: null,
        nextAttemptAt: null,
      });
      return Promise.resolve();
    },
    markFailed({ id, attempts }, plan: FailurePlan) {
      change(id, {
        status: plan.nextAttemptAt === null ? "failed" : "queued",
        attempts: plan.countsAttempt ? attempts + 1 : attempts,
        lastError: plan.error,
        nextAttemptAt: plan.nextAttemptAt,
      });
      return Promise.resolve();
    },
    purgeTemplateData(createdBefore) {
      for (const { id, createdAt } of rows.values()) {
        if (createdAt < createdBefore) change(id, { data: null });
      }
      return Promise.resolve();
    },
  };
}
