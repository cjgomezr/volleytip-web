import { redirectToAttachment } from "~/lib/panel/message-attachment.server";

import type { Route } from "./+types/message-attachment";

// Solo responde: no pinta ninguna pantalla.
export function loader(args: Route.LoaderArgs): Promise<Response> {
  return redirectToAttachment(args);
}
