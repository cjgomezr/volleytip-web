/**
 * La tabla `email_log`: un registro por cada correo que el sitio intenta
 * enviar. Solo la escribe el servidor, con la llave de servicio.
 */

import type { Database, Json } from "../database.types";
import type { Language } from "../i18n/languages";
import type { TypedSupabaseClient } from "../supabase/typed-client";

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
  /** Anota un intento que falló. */
  markFailed(record: EmailLogRecord, error: string): Promise<void>;
}

type EmailLogChanges = Database["public"]["Tables"]["email_log"]["Update"];

const RECORD_COLUMNS = "id, status, attempts, last_error";
const UNIQUE_VIOLATION = "23505";

interface RecordRow {
  readonly id: string;
  readonly status: EmailStatus;
  readonly attempts: number;
  readonly last_error: string | null;
}

function toRecord({ last_error, ...row }: RecordRow): EmailLogRecord {
  return { ...row, lastError: last_error };
}

function describeFailure(
  operation: string,
  error: { readonly message: string },
): Error {
  return new Error(`No se pudo ${operation} en email_log: ${error.message}`, {
    cause: error,
  });
}

async function findByKey(
  client: TypedSupabaseClient,
  idempotencyKey: string,
): Promise<EmailLogRecord> {
  const { data, error } = await client
    .from("email_log")
    .select(RECORD_COLUMNS)
    .eq("idempotency_key", idempotencyKey)
    .single();
  if (error !== null) {
    throw describeFailure("leer la fila", error);
  }
  return toRecord(data);
}

async function queue(
  client: TypedSupabaseClient,
  entry: NewEmailLogEntry,
): Promise<QueuedEmail> {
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
    .single();
  if (error === null) {
    return { record: toRecord(data), isNew: true };
  }
  if (error.code !== UNIQUE_VIOLATION) {
    throw describeFailure("crear la fila", error);
  }
  const record = await findByKey(client, entry.idempotencyKey);
  return { record, isNew: false };
}

async function update(
  client: TypedSupabaseClient,
  id: string,
  changes: EmailLogChanges,
): Promise<void> {
  const { error } = await client.from("email_log").update(changes).eq("id", id);
  if (error !== null) {
    throw describeFailure("anotar el resultado", error);
  }
}

export function createEmailLog(client: TypedSupabaseClient): EmailLog {
  return {
    queue: (entry) => queue(client, entry),
    markSent: (record, { providerId, sentAt }) =>
      update(client, record.id, {
        status: "sent",
        attempts: record.attempts + 1,
        provider_id: providerId,
        sent_at: sentAt.toISOString(),
        last_error: null,
      }),
    markFailed: (record, error) =>
      update(client, record.id, {
        status: "failed",
        attempts: record.attempts + 1,
        last_error: error,
      }),
  };
}
