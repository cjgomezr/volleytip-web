// Ruta de recurso que dispara la tarea de correos: la llama `pg_cron` cada
// cinco minutos (FR-069). No pide sesión, la autentica el secreto.
import { runEmailTask } from "~/lib/email/run-email-task.server";

import type { Route } from "./+types/email-tasks";

const METHOD_NOT_ALLOWED = 405;

function rejectMethod(): Response {
  return new Response(null, {
    status: METHOD_NOT_ALLOWED,
    headers: { Allow: "POST" },
  });
}

export function loader(): Response {
  return rejectMethod();
}

export async function action({ request }: Route.ActionArgs): Promise<Response> {
  return request.method === "POST" ? runEmailTask(request) : rejectMethod();
}
