/**
 * Una corrida de la tarea de correos (FR-069): reintenta lo que ya venció y
 * borra los datos de plantilla viejos.
 */

import type { Json } from "../database.types";
import { serverEnv } from "../env.server";
import { DEFAULT_LANGUAGE, isSupportedLanguage } from "../i18n/languages";
import { createServiceSupabaseClient } from "../supabase/service-client.server";
import { deliverEmail, type DeliveryContext } from "./deliver-email.server";
import {
  createEmailRetryStore,
  type DueEmail,
  type EmailRetryStore,
} from "./email-retry-store.server";
import type { DeliveryFailure, DeliveryResult } from "./email-transport";
import { openEmailTransport } from "./open-email-transport.server";
import { loadReplyAttachments } from "./reply-attachment-files.server";
import { planFailure } from "./retry-policy";
import { isEmailTemplateName, type EmailMessage } from "./templates.server";

export const EMAILS_PER_RUN = 20;
/** Más de lo que tarda una corrida llena: con adjuntos, cada correo puede
 * esperar al almacenamiento (15 s) y al proveedor (20 s). */
const CLAIM_LEASE_SECONDS = 900;
const TEMPLATE_DATA_RETENTION_DAYS = 90;
const MS_PER_DAY = 86_400_000;

export interface RetryDependencies extends DeliveryContext {
  readonly store: EmailRetryStore;
  readonly now: () => Date;
}

export interface RetrySummary {
  readonly claimed: number;
  readonly sent: number;
  readonly requeued: number;
  readonly failed: number;
}

type Outcome = "sent" | "requeued" | "failed";

function openDependencies(): RetryDependencies {
  const client = createServiceSupabaseClient();
  return {
    loadAttachments: (replyId) => loadReplyAttachments(client, replyId),
    store: createEmailRetryStore(client),
    transport: openEmailTransport(serverEnv),
    now: () => new Date(),
    siteOrigin: serverEnv.siteOrigin,
  };
}

function isDataObject(data: Json | null): boolean {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}

/** La plantilla con los datos guardados, o por qué ya no se puede armar. */
function readMessage({ template, data }: DueEmail): EmailMessage | string {
  if (!isEmailTemplateName(template)) {
    return `La plantilla "${template}" ya no existe.`;
  }
  if (!isDataObject(data)) {
    return "Los datos de la plantilla ya se borraron.";
  }
  // La fila se guardó con los datos de su plantilla; el tipo no lo sabe.
  return { template, data } as unknown as EmailMessage;
}

async function attempt(
  email: DueEmail,
  dependencies: RetryDependencies,
): Promise<DeliveryResult> {
  const message = readMessage(email);
  if (typeof message === "string") {
    return { ok: false, kind: "permanent", error: message };
  }
  const { id, to, locale, generation } = email;
  const idempotencyKey = generation === 0 ? id : `${id}:${String(generation)}`;
  const language = isSupportedLanguage(locale) ? locale : DEFAULT_LANGUAGE;
  return deliverEmail({ idempotencyKey, to, language, message }, dependencies);
}

async function record(
  email: DueEmail,
  result: DeliveryResult,
  { store, now }: RetryDependencies,
): Promise<Outcome> {
  const row = { ...email, status: "queued", lastError: null } as const;
  let outcome: Outcome = "sent";
  let write: () => Promise<void>;
  if (result.ok) {
    const details = { providerId: result.providerId, sentAt: now() };
    write = () => store.markSent(row, details);
  } else {
    const plan = planFailure(result, { attempts: email.attempts, now: now() });
    outcome = plan.nextAttemptAt === null ? "failed" : "requeued";
    write = () => store.markFailed(row, plan);
  }
  try {
    await write();
  } catch (error) {
    // La fila vuelve a salir al vencer su plazo, con la misma llave: el
    // proveedor no la envía dos veces. Las demás no esperan por ella.
    console.error(
      `No se pudo anotar el resultado del correo ${email.id}`,
      error,
    );
  }
  return outcome;
}

async function retryEach(
  emails: readonly DueEmail[],
  dependencies: RetryDependencies,
): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  // Con la cuota agotada, preguntar por los demás da la misma respuesta.
  let exhaustedQuota: DeliveryFailure | null = null;
  // De a uno: el proveedor limita las peticiones por segundo.
  for (const email of emails) {
    const result: DeliveryResult =
      exhaustedQuota ?? (await attempt(email, dependencies));
    if (!result.ok && result.kind === "quota") exhaustedQuota = result;
    outcomes.push(await record(email, result, dependencies));
  }
  return outcomes;
}

export async function retryDueEmails(
  dependencies: RetryDependencies = openDependencies(),
): Promise<RetrySummary> {
  const { store, now } = dependencies;
  const emails = await store.claimDue({
    limit: EMAILS_PER_RUN,
    leaseSeconds: CLAIM_LEASE_SECONDS,
  });
  const outcomes = await retryEach(emails, dependencies);
  await store.purgeTemplateData(
    new Date(now().getTime() - TEMPLATE_DATA_RETENTION_DAYS * MS_PER_DAY),
  );
  const count = (outcome: Outcome): number =>
    outcomes.filter((item) => item === outcome).length;
  return {
    claimed: emails.length,
    sent: count("sent"),
    requeued: count("requeued"),
    failed: count("failed"),
  };
}
