import type { ReactElement } from "react";
import { data } from "react-router";

import { ReplyTemplateEditorScreen } from "~/components/panel/reply-templates/reply-template-editor-screen";
import type { ReplyTemplateEditorView } from "~/lib/admin/reply-templates";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { updateReplyTemplate } from "~/lib/panel/reply-template-editor.server";
import {
  buildReplyTemplateEditorView,
  readStoredReplyTemplate,
} from "~/lib/panel/reply-templates-reader.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/reply-template-edit";

const NOT_FOUND_STATUS = 404;

export async function loader({
  context,
  params,
}: Route.LoaderArgs): Promise<ReplyTemplateEditorView> {
  const { client } = context.get(panelSessionContext);
  const id = params.templateId ?? "";
  const template = await readStoredReplyTemplate(client, id);
  if (template === null) throw data(null, { status: NOT_FOUND_STATUS });
  return buildReplyTemplateEditorView(client, template);
}

export const action = defineAdminAction({
  name: "reply_template.update",
  auditedFields: ["name", "subject", "body"],
  run: (args: Route.ActionArgs) => updateReplyTemplate(args),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

export default function ReplyTemplateEdit({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  // Cambiar de plantilla vuelve a montar el formulario con sus textos.
  return (
    <ReplyTemplateEditorScreen
      key={loaderData.templateId}
      {...loaderData}
      initialOutcome={withoutUnsent(actionData)}
    />
  );
}
