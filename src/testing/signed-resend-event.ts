import { createHmac, randomUUID } from "node:crypto";

/** Secreto de firma solo para pruebas: no es de ningún destino de Resend. */
export const TEST_WEBHOOK_SECRET =
  "whsec_c2VjcmV0by1kZS1hdmlzb3Mtc29sby1wYXJhLXBydWViYXM=";

export const OTHER_ENVIRONMENT_SECRET =
  "whsec_c2VjcmV0by1kZS1vdHJvLWVudG9ybm8tZGUtcHJ1ZWJh";

export const WEBHOOK_URL = "http://localhost/webhooks/resend";

export const EVENT_TIME = "2026-12-03T15:00:00.000Z";

export interface SigningOptions {
  readonly eventId?: string;
  readonly secret?: string;
  readonly signedAt?: Date;
}

/** Las tres cabeceras de Svix con que Resend firma un aviso. */
export function signResendBody(
  body: string,
  {
    eventId = `msg_${randomUUID()}`,
    secret = TEST_WEBHOOK_SECRET,
    signedAt = new Date(),
  }: SigningOptions = {},
): Record<string, string> {
  const timestamp = String(Math.floor(signedAt.getTime() / 1000));
  const key = Buffer.from(secret.replace("whsec_", ""), "base64");
  const signature = createHmac("sha256", key)
    .update(`${eventId}.${timestamp}.${body}`)
    .digest("base64");
  return {
    "svix-id": eventId,
    "svix-timestamp": timestamp,
    "svix-signature": `v1,${signature}`,
  };
}

export function buildSignedRequest(
  event: unknown,
  options: SigningOptions = {},
): Request {
  const body = JSON.stringify(event);
  return new Request(WEBHOOK_URL, {
    method: "POST",
    headers: signResendBody(body, options),
    body,
  });
}

/** Un aviso con la forma que documenta Resend (consultada el 3 de diciembre
 * de 2026). */
export function buildResendEvent(
  type: string,
  emailId: string,
  extra: Record<string, unknown> = {},
  createdAt: string = EVENT_TIME,
): unknown {
  return {
    type,
    created_at: createdAt,
    data: {
      email_id: emailId,
      created_at: "2026-12-03T14:59:00.000Z",
      from: "VolleyTip <team@volleytip.com>",
      to: ["ana@example.com"],
      subject: "Hola",
      ...extra,
    },
  };
}
