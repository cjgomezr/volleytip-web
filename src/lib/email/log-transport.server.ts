/**
 * El transporte de `local` y `test`: no sale nada a la red. Los correos quedan
 * en la memoria del proceso, de donde los leen las pruebas.
 */

import { randomUUID } from "node:crypto";

import type { EmailTransport, OutgoingEmail } from "./email-transport";

// El servidor de desarrollo puede quedar encendido mucho tiempo.
const KEPT_EMAILS = 100;

let loggedEmails: readonly OutgoingEmail[] = [];

/** Los correos "enviados" por este proceso, del más antiguo al más nuevo. */
export function readLoggedEmails(): readonly OutgoingEmail[] {
  return loggedEmails;
}

export function createLogTransport(): EmailTransport {
  return {
    deliver(email) {
      loggedEmails = [...loggedEmails, email].slice(-KEPT_EMAILS);
      return Promise.resolve({ ok: true, providerId: `log-${randomUUID()}` });
    },
  };
}
