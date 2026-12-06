/**
 * Arma un correo de `email_log` y lo entrega al transporte. Lo usan el primer
 * envío y los reintentos. No lanza: todo fallo vuelve clasificado.
 */

import type { Language } from "../i18n/languages";
import { describeError } from "./describe-error";
import {
  EMAIL_SENDER,
  type DeliveryResult,
  type EmailAttachment,
  type EmailTransport,
  type OutgoingEmail,
} from "./email-transport";
import { renderEmail, type EmailMessage } from "./templates.server";

export interface PendingEmail {
  /** Los reintentos solos repiten la llave, para no duplicar el correo. */
  readonly idempotencyKey: string;
  readonly to: string;
  readonly language: Language;
  readonly message: EmailMessage;
}

export interface DeliveryContext {
  readonly transport: EmailTransport;
  /** El dominio público (`SITE_ORIGIN`) que llevan los correos. */
  readonly siteOrigin: string;
  /** Los archivos de una respuesta, leídos del almacenamiento en cada
   * intento: `email_log` solo guarda de cuál respuesta son. */
  readonly loadAttachments?: (
    replyId: string,
  ) => Promise<readonly EmailAttachment[]>;
}

function buildEmail(
  { idempotencyKey, to, language, message }: PendingEmail,
  siteOrigin: string,
): OutgoingEmail {
  return {
    ...renderEmail(message, { language, siteOrigin }),
    from: EMAIL_SENDER,
    to,
    idempotencyKey,
  };
}

async function attachFiles(
  email: OutgoingEmail,
  { message }: PendingEmail,
  { loadAttachments }: DeliveryContext,
): Promise<OutgoingEmail> {
  if (message.template !== "reply") return email;
  const replyId = message.data.attachmentsOf;
  if (replyId === undefined) return email;
  if (loadAttachments === undefined) {
    throw new Error("No hay de dónde leer los adjuntos.");
  }
  return { ...email, attachments: [...(await loadAttachments(replyId))] };
}

export async function deliverEmail(
  pending: PendingEmail,
  context: DeliveryContext,
): Promise<DeliveryResult> {
  const { transport, siteOrigin } = context;
  let email: OutgoingEmail;
  try {
    email = buildEmail(pending, siteOrigin);
  } catch (error) {
    // Con la misma plantilla y los mismos datos volvería a fallar igual.
    return {
      ok: false,
      kind: "permanent",
      error: `No se pudo armar el correo: ${describeError(error)}`,
    };
  }
  // Un almacenamiento que no responde es pasajero, como la red.
  try {
    return await transport.deliver(await attachFiles(email, pending, context));
  } catch (error) {
    return {
      ok: false,
      kind: "transient",
      error: `No se pudo enviar el correo: ${describeError(error)}`,
    };
  }
}
