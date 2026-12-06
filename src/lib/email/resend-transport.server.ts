/**
 * Envía por Resend. Es de servidor: la llave no sale de aquí.
 *
 * Contrato según la documentación de Resend, consultada el 1 de diciembre de
 * 2026:
 * https://resend.com/docs/api-reference/emails/send-email
 * https://resend.com/docs/dashboard/emails/idempotency-keys
 * https://resend.com/docs/api-reference/errors
 * y, para los reintentos, el 5 de diciembre de 2026:
 * https://resend.com/docs/api-reference/rate-limit
 * y, para los adjuntos, el 6 de diciembre de 2026:
 * https://resend.com/docs/dashboard/emails/attachments
 * https://resend.com/docs/knowledge-base/what-attachment-types-are-not-supported
 * Van en `attachments` con `filename` y `content` (el cliente pasa un Buffer a
 * Base64). Un correo no pasa de 40 MB ya codificado: 10 MB quedan en unos 14.
 * PDF, JPG, PNG y WebP no están entre las extensiones prohibidas.
 */

import { Resend, type ErrorResponse } from "resend";

import type {
  DeliveryFailure,
  DeliveryResult,
  EmailTransport,
} from "./email-transport";

const REQUEST_TIMEOUT_MS = 5_000;
// Subir hasta 10 MB (unos 14 en Base64) pide más que un correo de texto.
const ATTACHMENT_TIMEOUT_MS = 20_000;
const MS_PER_SECOND = 1_000;

function describeTimeout(timeoutMs: number): string {
  return `Resend no respondió en ${String(timeoutMs / MS_PER_SECOND)} segundos.`;
}

// La cuota del mes también espera al día siguiente: no gasta intentos.
const QUOTA_ERRORS: readonly string[] = [
  "daily_quota_exceeded",
  "monthly_quota_exceeded",
];
// El correo en sí está mal. `invalid_idempotent_request`: Resend ya recibió
// esta fila con otro contenido, y volver a pedirlo podría duplicarla.
const PERMANENT_ERRORS: readonly string[] = [
  "invalid_attachment",
  "invalid_idempotency_key",
  "invalid_idempotent_request",
  "invalid_parameter",
  "missing_required_field",
];
// `validation_error` con estos estados es del correo; con 401 o 403 es de la
// configuración (llave o dominio) y una persona lo puede arreglar.
const INVALID_EMAIL_STATUSES: readonly number[] = [400, 422];

function classify({
  name,
  statusCode,
}: ErrorResponse): DeliveryFailure["kind"] {
  if (QUOTA_ERRORS.includes(name)) return "quota";
  const isInvalidEmail =
    name === "validation_error" &&
    INVALID_EMAIL_STATUSES.includes(statusCode ?? 0);
  return PERMANENT_ERRORS.includes(name) || isInvalidEmail
    ? "permanent"
    : "transient";
}

function readRetryAfter(
  headers: Record<string, string> | null,
): number | undefined {
  const seconds = Number(headers?.["retry-after"]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

// Puede ser de un intento que sí salió: que nadie lo reintente a ciegas.
const ALREADY_RECEIVED =
  "Resend ya recibió este envío con otro contenido: puede que haya llegado.";

function explainRejection(
  error: ErrorResponse,
  kind: DeliveryFailure["kind"],
): string {
  const reason = describeRejection(error);
  if (kind === "quota") return `Se acabó la cuota de envíos. ${reason}`;
  return error.name === "invalid_idempotent_request"
    ? `${ALREADY_RECEIVED} ${reason}`
    : reason;
}

function buildRejection(
  error: ErrorResponse,
  headers: Record<string, string> | null,
): DeliveryFailure {
  const kind = classify(error);
  return {
    ok: false,
    kind,
    error: explainRejection(error, kind),
    retryAfterSeconds: readRetryAfter(headers),
  };
}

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
      const timeoutMs = email.attachments
        ? ATTACHMENT_TIMEOUT_MS
        : REQUEST_TIMEOUT_MS;
      const timer = setTimeout(() => {
        abort.abort();
      }, timeoutMs);
      try {
        const { data, error, headers } = await resend.emails.send(email, {
          idempotencyKey,
          signal: abort.signal,
        });
        if (error !== null) {
          // Cortada por tiempo, el cliente solo dice que no pudo pedir.
          return abort.signal.aborted
            ? {
                ok: false,
                kind: "transient",
                error: describeTimeout(timeoutMs),
              }
            : buildRejection(error, headers);
        }
        if (typeof data.id !== "string") {
          return {
            ok: false,
            kind: "transient",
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
