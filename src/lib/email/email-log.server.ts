/**
 * La tabla `email_log`: un registro por cada correo que el sitio intenta
 * enviar. Solo la escribe el servidor, con la llave de servicio.
 */

import type { Database, Json } from "../database.types";
import type { Language } from "../i18n/languages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import type { FailurePlan } from "./retry-policy";

export type EmailStatus = Database["public"]["Enums"]["email_status"];

/** A qué se refiere un correo: un mensaje, un pedido. */
export interface EmailReference {
  readonly entity: string;
  readonly id: string;
}

export interface NewEmailLogEntry {
  readonly idempotencyKey: string;
  readonly template: string;
  /** Ya en minúsculas y sin espacios. */
  readonly to: string;
  readonly language: Language;
  readonly data: Json;
  readonly related: EmailReference | null;
}

export interface EmailLogRecord {
  readonly id: string;
  readonly template: string;
  readonly to: string;
  readonly status: EmailStatus;
  readonly attempts: number;
  readonly lastError: string | null;
}

export interface QueuedEmail {
  readonly record: EmailLogRecord;
  /** `false` cuando la llave ya tenía fila: ese correo no se vuelve a enviar. */
  readonly isNew: boolean;
}

export interface SentDetails {
  readonly providerId: string;
  readonly sentAt: Date;
}

/** Cada método lanza si la base no responde o rechaza el cambio. */
export interface EmailLog {
  /** Crea la fila en cola, o entrega la que ya tiene esa llave. */
  queue(entry: NewEmailLogEntry): Promise<QueuedEmail>;
  /** Anota un intento que salió bien. */
  markSent(record: EmailLogRecord, details: SentDetails): Promise<void>;
  /** Anota un intento que falló: vuelve a la cola con su próxima fecha o
   * queda fallido. */
  markFailed(record: EmailLogRecord, plan: FailurePlan): Promise<void>;
}

type EmailLogChanges = Database["public"]["Tables"]["email_log"]["Update"];

const RECORD_COLUMNS =
  "id, template, to_email, status, attempts, last_error, delivery_reason";
const UNIQUE_VIOLATION = "23505";
// Quien envía está esperando: una base que no contesta no lo deja colgado.
const QUERY_TIMEOUT_MS = 3_000;

interface RecordRow {
  readonly id: string;
  readonly template: string;
  readonly to_email: string;
  readonly status: EmailStatus;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly delivery_reason: string | null;
}

function toRecord({
  to_email,
  last_error,
  delivery_reason,
  ...row
}: RecordRow): EmailLogRecord {
  // Un fallo o un rebote que avisó Resend deja su motivo en otra columna.
  return { ...row, to: to_email, lastError: last_error ?? delivery_reason };
}

/** Solo el código y el mensaje: el error entero de la base repite la fila,
 * con el destinatario y los datos de la plantilla, y esto va a los registros
 * del servidor. */
function describeFailure(
  operation: string,
  { code, message }: { readonly code: string; readonly message: string },
): Error {
  return new Error(
    `No se pudo ${operation} en email_log (${code}): ${message}`,
  );
}

interface Connection {
  readonly client: TypedSupabaseClient;
  readonly timeoutMs: number;
}

async function findByKey(
  { client, timeoutMs }: Connection,
  idempotencyKey: string,
): Promise<EmailLogRecord> {
  const { data, error } = await client
    .from("email_log")
    .select(RECORD_COLUMNS)
    .eq("idempotency_key", idempotencyKey)
    .abortSignal(AbortSignal.timeout(timeoutMs))
    .single();
  if (error !== null) {
    throw describeFailure("leer la fila", error);
  }
  return toRecord(data);
}

async function queue(
  connection: Connection,
  entry: NewEmailLogEntry,
): Promise<QueuedEmail> {
  const { client, timeoutMs } = connection;
  // Se inserta sin preguntar antes: la regla única de la llave decide cuál de
  // dos pedidos a la vez es el que envía.
  const { data, error } = await client
    .from("email_log")
    .insert({
      idempotency_key: entry.idempotencyKey,
      template: entry.template,
      to_email: entry.to,
      locale: entry.language,
      template_data: entry.data,
      related_entity: entry.related?.entity ?? null,
      related_id: entry.related?.id ?? null,
    })
    .select(RECORD_COLUMNS)
    .abortSignal(AbortSignal.timeout(timeoutMs))
    .single();
  if (error === null) {
    return { record: toRecord(data), isNew: true };
  }
  if (error.code !== UNIQUE_VIOLATION) {
    throw describeFailure("crear la fila", error);
  }
  const record = await findByKey(connection, entry.idempotencyKey);
  return { record, isNew: false };
}

async function update(
  { client, timeoutMs }: Connection,
  id: string,
  changes: EmailLogChanges,
): Promise<void> {
  const { error } = await client
    .from("email_log")
    .update(changes)
    .eq("id", id)
    .abortSignal(AbortSignal.timeout(timeoutMs));
  if (error !== null) {
    throw describeFailure("anotar el resultado", error);
  }
}

export function createEmailLog(
  client: TypedSupabaseClient,
  timeoutMs: number = QUERY_TIMEOUT_MS,
): EmailLog {
  const connection: Connection = { client, timeoutMs };
  return {
    queue: (entry) => queue(connection, entry),
    markSent: (record, { providerId, sentAt }) =>
      update(connection, record.id, {
        status: "sent",
        attempts: record.attempts + 1,
        provider_id: providerId,
        sent_at: sentAt.toISOString(),
        last_error: null,
        next_attempt_at: null,
      }),
    markFailed: (record, { error, nextAttemptAt, countsAttempt }) =>
      update(connection, record.id, {
        status: nextAttemptAt === null ? "failed" : "queued",
        attempts: record.attempts + (countsAttempt ? 1 : 0),
        last_error: error,
        next_attempt_at: nextAttemptAt?.toISOString() ?? null,
      }),
  };
}
