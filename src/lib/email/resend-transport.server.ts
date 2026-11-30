/**
 * Envía por Resend. Es de servidor: la llave no sale de aquí.
 *
 * Contrato según la documentación de Resend, consultada el 1 de diciembre de
 * 2026:
 * https://resend.com/docs/api-reference/emails/send-email
 * https://resend.com/docs/dashboard/emails/idempotency-keys
 * https://resend.com/docs/api-reference/errors
 */

import { Resend, type ErrorResponse } from "resend";

import type { DeliveryResult, EmailTransport } from "./email-transport";

const REQUEST_TIMEOUT_MS = 5_000;
const MS_PER_SECOND = 1_000;
const TIMEOUT_ERROR = `Resend no respondió en ${String(REQUEST_TIMEOUT_MS / MS_PER_SECOND)} segundos.`;

function describeRejection({
  name,
  statusCode,
  message,
}: ErrorResponse): string {
  const status = statusCode === null ? "sin respuesta" : String(statusCode);
  return `Resend rechazó el correo (${name}, ${status}): ${message}`;
}

export function createResendTransport(apiKey: string): EmailTransport {
  const resend = new Resend(apiKey);
  return {
    async deliver({ idempotencyKey, ...email }): Promise<DeliveryResult> {
      // El cliente no trae tiempo límite; la señal corta la petición.
      const abort = new AbortController();
      const timer = setTimeout(() => {
        abort.abort();
      }, REQUEST_TIMEOUT_MS);
      try {
        const { data, error } = await resend.emails.send(email, {
          idempotencyKey,
          signal: abort.signal,
        });
        if (error !== null) {
          // Cortada por tiempo, el cliente solo dice que no pudo pedir.
          const reason = abort.signal.aborted
            ? TIMEOUT_ERROR
            : describeRejection(error);
          return { ok: false, error: reason };
        }
        if (typeof data.id !== "string") {
          return {
            ok: false,
            error: "Resend respondió sin el identificador del correo.",
          };
        }
        return { ok: true, providerId: data.id };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
