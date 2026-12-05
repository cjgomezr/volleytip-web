/**
 * Atiende la llamada de `pg_cron` a la tarea de correos. Solo corre con el
 * secreto del entorno en `Authorization: Bearer`.
 */

import { createHash, timingSafeEqual } from "node:crypto";

import { serverEnv } from "../env.server";
import { retryDueEmails, type RetrySummary } from "./retry-emails.server";

export interface EmailTaskDependencies {
  /** `null` cuando el entorno no tiene secreto: no atiende a nadie. */
  readonly secret: string | null;
  readonly run: () => Promise<RetrySummary>;
}

const UNAUTHORIZED = 401;
const SERVER_ERROR = 500;

function openDependencies(): EmailTaskDependencies {
  return { secret: serverEnv.emailTaskSecret, run: () => retryDueEmails() };
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Compara resúmenes del mismo largo: el tiempo no delata el secreto. */
function carriesSecret(request: Request, secret: string): boolean {
  const received = request.headers.get("Authorization") ?? "";
  return timingSafeEqual(digest(received), digest(`Bearer ${secret}`));
}

export async function runEmailTask(
  request: Request,
  { secret, run }: EmailTaskDependencies = openDependencies(),
): Promise<Response> {
  if (secret === null) {
    console.error(
      "Llamaron a la tarea de correos y falta EMAIL_TASK_SECRET: no se atiende.",
    );
    return new Response(null, { status: UNAUTHORIZED });
  }
  if (!carriesSecret(request, secret)) {
    return new Response(null, { status: UNAUTHORIZED });
  }
  try {
    return Response.json(await run());
  } catch (error) {
    console.error("La tarea de correos falló", error);
    return new Response(null, { status: SERVER_ERROR });
  }
}
