/**
 * Lee un aviso de Resend: primero comprueba la firma sobre el cuerpo crudo y
 * después lo interpreta.
 *
 * Contrato según la documentación de Resend, consultada el 3 de diciembre de
 * 2026:
 * https://resend.com/docs/webhooks/verify-webhooks-requests
 * https://resend.com/docs/webhooks/event-types
 */

import { Resend } from "resend";
import { z } from "zod";

import type { DeliveryEvent } from "./delivery-events.server";

export type ResendWebhookReading =
  | { readonly kind: "delivery"; readonly event: DeliveryEvent }
  /** Firmado, pero de un tipo que el sitio no maneja. */
  | { readonly kind: "ignored" }
  | { readonly kind: "unsigned" }
  | { readonly kind: "too_large" }
  | { readonly kind: "malformed" };

const STATUS_BY_TYPE = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
} as const satisfies Record<string, DeliveryEvent["status"]>;

const MAX_REASON_LENGTH = 1_000;
// Un aviso real pesa unos pocos KB. La ruta no pide sesión: sin tope, un
// cuerpo enorme se guardaría entero en memoria antes de mirar la firma.
const MAX_BODY_BYTES = 256 * 1024;
// El identificador lo escribe quien llama: no llena el registro.
const MAX_LOGGED_ID_LENGTH = 64;
const VERIFICATION_ERROR = "WebhookVerificationError";
// El cliente exige una llave para construirse, pero verificar una firma no la
// usa ni sale a la red. En `local` y `test` no hay llave de verdad.
const UNUSED_API_KEY = "re_solo_para_verificar_firmas";

const typeSchema = z.object({ type: z.string() });

const eventSchema = z.object({
  created_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
  data: z.object({
    email_id: z.string().min(1),
    bounce: z
      .object({
        type: z.string().optional(),
        subType: z.string().optional(),
        message: z.string().optional(),
      })
      .optional(),
    failed: z.object({ reason: z.string().optional() }).optional(),
  }),
});

type EventData = z.infer<typeof eventSchema>["data"];

function isHandledType(type: string): type is keyof typeof STATUS_BY_TYPE {
  return Object.hasOwn(STATUS_BY_TYPE, type);
}

function describeBounce({ bounce }: EventData): string {
  if (bounce === undefined) return "";
  const kind = [bounce.type, bounce.subType].filter(Boolean).join(", ");
  return [kind, bounce.message].filter(Boolean).join(": ");
}

function readReason(type: string, data: EventData): string | null {
  let reason = "";
  if (type === "email.bounced") reason = describeBounce(data);
  if (type === "email.failed") reason = data.failed?.reason ?? "";
  // Por caracteres: cortar un emoji por la mitad lo rechaza la base.
  return reason === ""
    ? null
    : Array.from(reason).slice(0, MAX_REASON_LENGTH).join("");
}

function interpret(payload: unknown, eventId: string): ResendWebhookReading {
  const typed = typeSchema.safeParse(payload);
  if (!typed.success) return { kind: "malformed" };
  const { type } = typed.data;
  if (!isHandledType(type)) return { kind: "ignored" };
  const parsed = eventSchema.safeParse(payload);
  if (!parsed.success) return { kind: "malformed" };
  const { created_at: createdAt, data } = parsed.data;
  return {
    kind: "delivery",
    event: {
      eventId,
      type,
      providerId: data.email_id,
      status: STATUS_BY_TYPE[type],
      occurredAt: new Date(createdAt),
      reason: readReason(type, data),
    },
  };
}

/** El texto del cuerpo, o `null` si pasa del tope. Cuenta lo que llega: un
 * envío por partes no declara su tamaño. */
async function readLimitedBody(request: Request): Promise<string | null> {
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      // En el servidor real cancelar cierra la conexión, así que quien envía
      // puede ver el corte en vez del 413.
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

export async function readResendWebhook(
  request: Request,
  secret: string,
): Promise<ResendWebhookReading> {
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  if (!id || !timestamp || !signature) return { kind: "unsigned" };
  // El texto tal como llegó: volver a escribir el JSON rompería la firma.
  const payload = await readLimitedBody(request);
  if (payload === null) return { kind: "too_large" };
  let verified: unknown;
  try {
    verified = new Resend(UNUSED_API_KEY).webhooks.verify({
      payload,
      headers: { id, timestamp, signature },
      webhookSecret: secret,
    });
  } catch (error) {
    // La firma se comprueba antes de leer el JSON: un `SyntaxError` es de un
    // cuerpo bien firmado que no se puede leer.
    if (error instanceof SyntaxError) return { kind: "malformed" };
    // Lo que no sea un rechazo de la firma (un secreto mal pegado) sube.
    if (!(error instanceof Error) || error.name !== VERIFICATION_ERROR) {
      throw error;
    }
    console.warn(
      `Aviso de Resend ${id.slice(0, MAX_LOGGED_ID_LENGTH)} rechazado: ${error.message}`,
    );
    return { kind: "unsigned" };
  }
  return interpret(verified, id);
}
