import type { ReactElement } from "react";

import { ReplyTemplateListScreen } from "~/components/panel/reply-templates/reply-template-list-screen";
import type { ReplyTemplateListView } from "~/lib/admin/reply-templates";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { setReplyTemplateActive } from "~/lib/panel/reply-template-list-actions.server";
import { loadReplyTemplateList } from "~/lib/panel/reply-templates-reader.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/reply-template-deactivate";

export function loader(args: Route.LoaderArgs): Promise<ReplyTemplateListView> {
  return loadReplyTemplateList(args);
}

export const action = defineAdminAction({
  name: "reply_template.deactivate",
  auditedFields: ["is_active"],
  run: (args: Route.ActionArgs) => setReplyTemplateActive(args, false),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

// Solo se pinta sin JavaScript: con él, el botón envía sin salir de la lista.
export default function ReplyTemplateDeactivate({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  return (
    <ReplyTemplateListScreen
      {...loaderData}
      initialOutcome={withoutUnsent(actionData)}
    />
  );
}
