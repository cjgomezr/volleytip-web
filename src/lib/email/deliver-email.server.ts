/**
 * Arma un correo de `email_log` y lo entrega al transporte. Lo usan el primer
 * envío y los reintentos. No lanza: todo fallo vuelve clasificado.
 */

import type { Language } from "../i18n/languages";
import { describeError } from "./describe-error";
import {
  EMAIL_SENDER,
  type DeliveryResult,
  type EmailTransport,
  type OutgoingEmail,
} from "./email-transport";
import { renderEmail, type EmailMessage } from "./templates.server";

export interface PendingEmail {
  /** El id de su fila: cada reintento lleva la misma llave. */
  readonly id: string;
  readonly to: string;
  readonly language: Language;
  readonly message: EmailMessage;
}

export interface DeliveryContext {
  readonly transport: EmailTransport;
  /** El dominio público (`SITE_ORIGIN`) que llevan los correos. */
  readonly siteOrigin: string;
}

function buildEmail(
  { id, to, language, message }: PendingEmail,
  siteOrigin: string,
): OutgoingEmail {
  return {
    ...renderEmail(message, { language, siteOrigin }),
    from: EMAIL_SENDER,
    to,
    idempotencyKey: id,
  };
}

export async function deliverEmail(
  pending: PendingEmail,
  { transport, siteOrigin }: DeliveryContext,
): Promise<DeliveryResult> {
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
  try {
    return await transport.deliver(email);
  } catch (error) {
    return {
      ok: false,
      kind: "transient",
      error: `No se pudo enviar el correo: ${describeError(error)}`,
    };
  }
}
