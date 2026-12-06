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
import { deliverEmail, type DeliveryContext } from "./deliver-email.server";
import { describeError } from "./describe-error";
import {
  createEmailLog,
  type EmailLog,
  type EmailLogRecord,
  type EmailReference,
  type NewEmailLogEntry,
  type QueuedEmail,
} from "./email-log.server";
import type { DeliveryResult, EmailTransport } from "./email-transport";
import { openEmailTransport } from "./open-email-transport.server";
import { loadReplyAttachments } from "./reply-attachment-files.server";
import { planFailure } from "./retry-policy";
import type { EmailMessage } from "./templates.server";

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
      /** `queued`: la fila de esa llave todavía no tiene resultado, porque
       * otro pedido lo está enviando, porque no se pudo anotar o porque quien
       * la creó nunca llegó a enviar. No cuenta como entregado. */
      readonly status: "sent" | "queued";
      readonly emailLogId: string;
    }
  | {
      readonly ok: false;
      /** `null` cuando este pedido no quedó registrado: no se envió nada. */
      readonly emailLogId: string | null;
      readonly error: string;
    };

export interface EmailDependencies {
  readonly log: EmailLog;
  readonly transport: EmailTransport;
  readonly loadActiveLanguages: () => Promise<ActiveLanguages>;
  readonly now: () => Date;
  /** El dominio público (`SITE_ORIGIN`) que llevan los correos. */
  readonly siteOrigin: string;
  readonly loadAttachments?: DeliveryContext["loadAttachments"];
}

const UNDELIVERED = "El correo no se pudo entregar.";
const UNKNOWN_FAILURE = "El envío falló y no quedó anotado por qué.";
const REUSED_KEY =
  "La llave de idempotencia ya es de un envío con otro destinatario u otra plantilla.";

function openDependencies(): EmailDependencies {
  const client = createServiceSupabaseClient();
  return {
    loadAttachments: (replyId) => loadReplyAttachments(client, replyId),
    log: createEmailLog(client),
    transport: openEmailTransport(serverEnv),
    loadActiveLanguages: () => loadActiveLanguages(),
    now: () => new Date(),
    siteOrigin: serverEnv.siteOrigin,
  };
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

/** El resultado de un pedido cuya llave ya tenía fila. */
function describeExisting(
  { id, template, to, status, lastError }: EmailLogRecord,
  entry: NewEmailLogEntry,
): SendEmailResult {
  if (template !== entry.template || to !== entry.to) {
    // Es un error de quien llama: contestar "enviado" lo escondería.
    console.error(`${REUSED_KEY} Fila ${id}.`);
    return { ok: false, emailLogId: null, error: REUSED_KEY };
  }
  // En cola con un error: falló y espera su reintento. No cuenta como enviado.
  const isAwaitingRetry = status === "queued" && lastError !== null;
  if (status === "failed" || status === "bounced" || isAwaitingRetry) {
    return {
      ok: false,
      emailLogId: id,
      error:
        lastError ?? (status === "bounced" ? UNDELIVERED : UNKNOWN_FAILURE),
    };
  }
  // Los demás estados de entrega son de un correo que sí salió.
  return {
    ok: true,
    status: status === "queued" ? "queued" : "sent",
    emailLogId: id,
  };
}

async function buildEntry(
  request: EmailRequest,
  dependencies: EmailDependencies,
): Promise<NewEmailLogEntry & { readonly language: Language }> {
  return {
    idempotencyKey: request.idempotencyKey ?? randomUUID(),
    template: request.template,
    // DR-008: en minúsculas y sin espacios, como se guarda y como se envía.
    to: request.to.trim().toLowerCase(),
    language: await chooseLanguage(request.language, dependencies),
    data: request.data,
    related: request.related ?? null,
  };
}

/** Devuelve `failure` si la base no confirmó la fila: sin ella no se envía,
 * porque un correo sin registro no se puede reintentar. Si la base la guardó
 * y contestó tarde, queda en cola sin que nadie la esté enviando. */
async function queueEmail(
  entry: NewEmailLogEntry,
  log: EmailLog,
): Promise<QueuedEmail | { readonly failure: string }> {
  try {
    return await log.queue(entry);
  } catch (error) {
    console.error("No se pudo registrar un correo", error);
    return { failure: describeError(error) };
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
      const context = { attempts: record.attempts, now: now() };
      await log.markFailed(record, planFailure(outcome, context));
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
  const entry = await buildEntry(request, dependencies);
  const queued = await queueEmail(entry, dependencies.log);
  if ("failure" in queued) {
    return { ok: false, emailLogId: null, error: queued.failure };
  }
  const { record, isNew } = queued;
  if (!isNew) {
    return describeExisting(record, entry);
  }
  const { to, language } = entry;
  const outcome = await deliverEmail(
    { idempotencyKey: record.id, to, language, message: request },
    dependencies,
  );
  await recordOutcome(record, outcome, dependencies);
  return outcome.ok
    ? { ok: true, status: "sent", emailLogId: record.id }
    : { ok: false, emailLogId: record.id, error: outcome.error };
}
