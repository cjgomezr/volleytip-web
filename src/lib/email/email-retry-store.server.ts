/**
 * Lo que la tarea de reintentos hace en `email_log`. Tomar los pendientes es
 * una función de Postgres con bloqueo de fila (`claim_due_emails`).
 */

import type { Json } from "../database.types";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { createEmailLog, type EmailLog } from "./email-log.server";

export interface DueEmail {
  readonly id: string;
  readonly template: string;
  readonly to: string;
  readonly locale: string;
  /** `null` cuando ya se borraron por antiguos. */
  readonly data: Json | null;
  readonly attempts: number;
}

export interface ClaimOptions {
  readonly limit: number;
  /** Cuánto quedan apartadas las filas tomadas. */
  readonly leaseSeconds: number;
}

/** Cada método lanza si la base no responde o rechaza el cambio. */
export interface EmailRetryStore extends Pick<
  EmailLog,
  "markSent" | "markFailed"
> {
  claimDue(options: ClaimOptions): Promise<readonly DueEmail[]>;
  /** Borra los datos de plantilla de las filas anteriores a esa fecha. */
  purgeTemplateData(createdBefore: Date): Promise<void>;
}

export interface ServerEmailRetryStore extends EmailRetryStore {
  /** Devuelve un envío fallido a la cola con los intentos en cero (el botón
   * "Reintentar" del panel, #167). `false` si ese envío no se puede
   * reintentar. */
  requeue(id: string): Promise<boolean>;
}

const QUERY_TIMEOUT_MS = 5_000;

function describeFailure(
  operation: string,
  { code, message }: { readonly code: string; readonly message: string },
): Error {
  return new Error(
    `No se pudo ${operation} en email_log (${code}): ${message}`,
  );
}

async function claimDue(
  client: TypedSupabaseClient,
  { limit, leaseSeconds }: ClaimOptions,
): Promise<readonly DueEmail[]> {
  const { data, error } = await client
    .rpc("claim_due_emails", {
      p_limit: limit,
      p_lease_seconds: leaseSeconds,
    })
    .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
  if (error !== null) {
    throw describeFailure("tomar los pendientes", error);
  }
  return data.map(({ to_email, template_data, ...row }) => ({
    ...row,
    to: to_email,
    data: template_data,
  }));
}

async function purgeTemplateData(
  client: TypedSupabaseClient,
  createdBefore: Date,
): Promise<void> {
  const { error } = await client
    .from("email_log")
    .update({ template_data: null })
    .lt("created_at", createdBefore.toISOString())
    .not("template_data", "is", null)
    .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
  if (error !== null) {
    throw describeFailure("borrar los datos viejos", error);
  }
}

async function requeue(
  client: TypedSupabaseClient,
  id: string,
): Promise<boolean> {
  // Un solo cambio condicionado: dos pulsaciones no lo devuelven dos veces.
  const { data, error } = await client
    .from("email_log")
    .update({
      status: "queued",
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      provider_id: null,
      sent_at: null,
      delivery_at: null,
      delivery_reason: null,
    })
    .eq("id", id)
    .eq("status", "failed")
    .eq("retry_blocked", false)
    .not("template_data", "is", null)
    .select("id")
    .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
  if (error !== null) {
    throw describeFailure("devolver el envío a la cola", error);
  }
  return data.length > 0;
}

export function createEmailRetryStore(
  client: TypedSupabaseClient,
): ServerEmailRetryStore {
  const { markSent, markFailed } = createEmailLog(client);
  return {
    markSent,
    markFailed,
    claimDue: (options) => claimDue(client, options),
    purgeTemplateData: (createdBefore) =>
      purgeTemplateData(client, createdBefore),
    requeue: (id) => requeue(client, id),
  };
}
