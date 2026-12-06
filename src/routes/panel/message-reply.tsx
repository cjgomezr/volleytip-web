import type { ReactElement } from "react";

import { MessageScreen } from "~/components/panel/messages/message-screen";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { replyToMessage } from "~/lib/panel/message-reply.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/message-reply";

// Sin JavaScript, el envío vuelve a pintar el detalle con su resultado.
export { loadMessageView as loader } from "~/lib/panel/load-message-view.server";

export const action = defineAdminAction({
  name: "message.reply",
  auditedFields: ["reply_id", "attachment_count"],
  run: (args: Route.ActionArgs) => replyToMessage(args),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

export default function PanelMessageReply({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  return (
    <MessageScreen {...loaderData} initialOutcome={withoutUnsent(actionData)} />
  );
}
