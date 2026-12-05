/**
 * Qué se hace con un envío que falló (FR-069): cuándo se vuelve a intentar,
 * si gasta un intento y cuándo se deja de insistir.
 */

import type { DeliveryFailure } from "./email-transport";

export const MAX_EMAIL_ATTEMPTS = 5;

/** La espera después de cada intento fallido, del primero al cuarto. */
const RETRY_DELAYS_MINUTES = [5, 15, 60, 240] as const;
const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
// Un margen sobre la medianoche UTC, cuando Resend repone la cuota del día.
const QUOTA_RESET_MARGIN_MINUTES = 5;

export interface FailurePlan {
  readonly error: string;
  readonly countsAttempt: boolean;
  /** `null`: queda fallido y no se vuelve a intentar. */
  readonly nextAttemptAt: Date | null;
}

interface FailureContext {
  /** Los intentos anteriores a este. */
  readonly attempts: number;
  readonly now: Date;
}

function startOfNextQuotaDay(now: Date): Date {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      QUOTA_RESET_MARGIN_MINUTES,
    ),
  );
}

function scheduleRetry(
  { retryAfterSeconds = 0 }: DeliveryFailure,
  { attempts, now }: FailureContext,
): Date | null {
  const isLastAttempt = attempts + 1 >= MAX_EMAIL_ATTEMPTS;
  const delayMinutes = RETRY_DELAYS_MINUTES[attempts];
  if (isLastAttempt || delayMinutes === undefined) return null;
  const delayMs = Math.max(
    delayMinutes * MS_PER_MINUTE,
    retryAfterSeconds * MS_PER_SECOND,
  );
  return new Date(now.getTime() + delayMs);
}

export function planFailure(
  failure: DeliveryFailure,
  context: FailureContext,
): FailurePlan {
  const { kind, error } = failure;
  switch (kind) {
    case "permanent":
      return { error, countsAttempt: true, nextAttemptAt: null };
    case "quota":
      return {
        error,
        countsAttempt: false,
        nextAttemptAt: startOfNextQuotaDay(context.now),
      };
    case "transient":
      return {
        error,
        countsAttempt: true,
        nextAttemptAt: scheduleRetry(failure, context),
      };
  }
}
