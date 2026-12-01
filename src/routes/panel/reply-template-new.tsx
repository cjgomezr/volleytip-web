import type { ReactElement } from "react";

import { ReplyTemplateEditorScreen } from "~/components/panel/reply-templates/reply-template-editor-screen";
import type { ReplyTemplateEditorView } from "~/lib/admin/reply-templates";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { createReplyTemplate } from "~/lib/panel/reply-template-editor.server";
import { buildReplyTemplateEditorView } from "~/lib/panel/reply-templates-reader.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/reply-template-new";

export function loader({
  context,
}: Route.LoaderArgs): Promise<ReplyTemplateEditorView> {
  const { client } = context.get(panelSessionContext);
  return buildReplyTemplateEditorView(client, null);
}

export const action = defineAdminAction({
  name: "reply_template.create",
  auditedFields: [
    "name",
    "locale",
    "subject",
    "body",
    "sort_order",
    "is_active",
  ],
  run: (args: Route.ActionArgs) => createReplyTemplate(args),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

export default function ReplyTemplateNew({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  return (
    <ReplyTemplateEditorScreen
      {...loaderData}
      initialOutcome={withoutUnsent(actionData)}
    />
  );
}
