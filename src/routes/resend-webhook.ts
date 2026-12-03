// Ruta de recurso donde Resend avisa qué pasó con cada correo (FR-069). No
// pide sesión: la firma es la que autentica. Al ser de recurso, React Router
// no le aplica la comprobación de origen de los formularios.
import { receiveResendEvent } from "~/lib/email/receive-resend-event.server";

import type { Route } from "./+types/resend-webhook";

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
  return request.method === "POST"
    ? receiveResendEvent(request)
    : rejectMethod();
}
