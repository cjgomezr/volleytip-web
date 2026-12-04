/**
 * Anota en la base lo que Resend avisa de un correo. La base decide, en una
 * sola transacción, si el aviso es repetido, desconocido o viejo.
 */

import type { TypedSupabaseClient } from "../supabase/typed-client";
import type { EmailStatus } from "./email-log.server";

export interface DeliveryEvent {
  /** Identificador del aviso: el mismo en cada reintento de Resend. */
  readonly eventId: string;
  readonly type: string;
  /** El identificador que Resend le dio al correo al enviarlo. */
  readonly providerId: string;
  readonly status: Exclude<EmailStatus, "queued">;
  readonly occurredAt: Date;
  readonly reason: string | null;
}

export type DeliveryEventOutcome =
  "applied" | "outdated" | "duplicate" | "unknown_email";

export interface DeliveryEvents {
  /** Lanza si la base no responde o rechaza el cambio. */
  record(event: DeliveryEvent): Promise<DeliveryEventOutcome>;
}

const QUERY_TIMEOUT_MS = 5_000;
const OUTCOMES: readonly string[] = [
  "applied",
  "outdated",
  "duplicate",
  "unknown_email",
] satisfies DeliveryEventOutcome[];

function isOutcome(value: unknown): value is DeliveryEventOutcome {
  return typeof value === "string" && OUTCOMES.includes(value);
}

export function createDeliveryEvents(
  client: TypedSupabaseClient,
): DeliveryEvents {
  return {
    async record(event) {
      const { data, error } = await client
        .rpc("record_email_event", {
          p_event_id: event.eventId,
          p_type: event.type,
          p_provider_id: event.providerId,
          p_status: event.status,
          p_occurred_at: event.occurredAt.toISOString(),
          // Los tipos generados no admiten nulo en un argumento.
          p_reason: event.reason ?? "",
        })
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
      if (error !== null) {
        throw new Error(
          `No se pudo anotar el aviso ${event.eventId} (${error.code}): ${error.message}`,
        );
      }
      if (!isOutcome(data)) {
        throw new Error(
          `La base respondió algo inesperado al aviso ${event.eventId}.`,
        );
      }
      return data;
    },
  };
}
