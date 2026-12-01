import type { ServerEnv } from "../env.server";
import type { EmailTransport } from "./email-transport";
import { createLogTransport } from "./log-transport.server";
import { createResendTransport } from "./resend-transport.server";

/** El transporte del entorno: Resend en los alojados, el de registro en
 * `local` y `test`. */
export function openEmailTransport({
  emailDelivery,
}: Pick<ServerEnv, "emailDelivery">): EmailTransport {
  return emailDelivery.transport === "resend"
    ? createResendTransport(emailDelivery.apiKey)
    : createLogTransport();
}
