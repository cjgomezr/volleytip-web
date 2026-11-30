/**
 * La única forma en que el sitio envía un correo (FR-068, FR-069). Cada
 * intento queda en `email_log` y ningún fallo llega a quien llama como
 * excepción.
 */

import { randomUUID } from "node:crypto";

import { loadActiveLanguages } from "../active-languages.server";
import { serverEnv } from "../env.server";
import type { ActiveLanguages } from "../i18n/active-languages";
import {
  DEFAULT_LANGUAGE,
  isSupportedLanguage,
  type Language,
} from "../i18n/languages";
import { createServiceSupabaseClient } from "../supabase/service-client.server";
import {
  createEmailLog,
  type EmailLog,
  type EmailLogRecord,
  type EmailReference,
} from "./email-log.server";
import {
  EMAIL_SENDER,
  type DeliveryResult,
  type EmailTransport,
} from "./email-transport";
import { openEmailTransport } from "./open-email-transport.server";
import { renderEmail, type EmailMessage } from "./templates.server";

export type EmailRequest = EmailMessage & {
  readonly to: string;
  /** El idioma de quien lo recibe. Si no está activo, sale en español. */
  readonly language: string;
  /** Pedir dos veces el mismo envío con la misma llave manda un solo correo.
   * Sin ella, cada pedido es un correo distinto. Hasta 256 caracteres. */
  readonly idempotencyKey?: string;
  readonly related?: EmailReference;
};

export type SendEmailResult =
  | {
      readonly ok: true;
      /** `queued`: otro pedido con la misma llave lo tiene en curso. */
      readonly status: "sent" | "queued";
      readonly emailLogId: string;
    }
  | {
      readonly ok: false;
      /** `null` cuando ni la fila se pudo crear: no se envió nada. */
      readonly emailLogId: string | null;
      readonly error: string;
    };

export interface EmailDependencies {
  readonly log: EmailLog;
  readonly transport: EmailTransport;
  readonly loadActiveLanguages: () => Promise<ActiveLanguages>;
  readonly now: () => Date;
}

const UNKNOWN_FAILURE = "El envío falló y no quedó anotado por qué.";

function openDependencies(): EmailDependencies {
  return {
    log: createEmailLog(createServiceSupabaseClient()),
    transport: openEmailTransport(serverEnv),
    loadActiveLanguages: () => loadActiveLanguages(),
    now: () => new Date(),
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function chooseLanguage(
  requested: string,
  { loadActiveLanguages: load }: EmailDependencies,
): Promise<Language> {
  const activeLanguages = await load();
  return isSupportedLanguage(requested) && activeLanguages.includes(requested)
    ? requested
    : DEFAULT_LANGUAGE;
}

/** El resultado de un envío que otro pedido con la misma llave ya creó. */
function describeExisting({
  id,
  status,
  lastError,
}: EmailLogRecord): SendEmailResult {
  return status === "failed"
    ? { ok: false, emailLogId: id, error: lastError ?? UNKNOWN_FAILURE }
    : { ok: true, status, emailLogId: id };
}

interface Delivery {
  readonly request: EmailRequest;
  readonly to: string;
  readonly language: Language;
  readonly record: EmailLogRecord;
}

async function attemptDelivery(
  { request, to, language, record }: Delivery,
  transport: EmailTransport,
): Promise<DeliveryResult> {
  try {
    return await transport.deliver({
      ...renderEmail(request, language),
      from: EMAIL_SENDER,
      to,
      // La fila es el envío: un reintento suyo lleva la misma llave.
      idempotencyKey: record.id,
    });
  } catch (error) {
    // La fila ya existe: el fallo se anota en ella en vez de subir.
    return {
      ok: false,
      error: `No se pudo enviar el correo: ${describeError(error)}`,
    };
  }
}

async function recordOutcome(
  record: EmailLogRecord,
  outcome: DeliveryResult,
  { log, now }: EmailDependencies,
): Promise<void> {
  try {
    if (outcome.ok) {
      await log.markSent(record, {
        providerId: outcome.providerId,
        sentAt: now(),
      });
    } else {
      await log.markFailed(record, outcome.error);
    }
  } catch (error) {
    // El correo ya salió o ya falló: quien llama tiene que saber cuál de las
    // dos, aunque la fila se quede en cola.
    console.error(
      `No se pudo anotar el resultado del correo ${record.id}`,
      error,
    );
  }
}

export async function sendEmail(
  request: EmailRequest,
  dependencies: EmailDependencies = openDependencies(),
): Promise<SendEmailResult> {
  // DR-008: en minúsculas y sin espacios, como se guarda y como se envía.
  const to = request.to.trim().toLowerCase();
  const language = await chooseLanguage(request.language, dependencies);
  let queued;
  try {
    queued = await dependencies.log.queue({
      idempotencyKey: request.idempotencyKey ?? randomUUID(),
      template: request.template,
      to,
      language,
      data: request.data,
      related: request.related ?? null,
    });
  } catch (error) {
    // Sin fila no se envía: un correo sin registro no se puede reintentar.
    console.error("No se pudo registrar un correo", error);
    return { ok: false, emailLogId: null, error: describeError(error) };
  }
  const { record, isNew } = queued;
  if (!isNew) {
    return describeExisting(record);
  }
  const outcome = await attemptDelivery(
    { request, to, language, record },
    dependencies.transport,
  );
  await recordOutcome(record, outcome, dependencies);
  return outcome.ok
    ? { ok: true, status: "sent", emailLogId: record.id }
    : { ok: false, emailLogId: record.id, error: outcome.error };
}
