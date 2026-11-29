import type { ReactElement } from "react";

import { TipEditorScreen } from "~/components/panel/tips/tip-editor-screen";
import type { TipEditorView } from "~/lib/admin/tip-editor";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { loadTipEditor } from "~/lib/panel/tip-editor-reader.server";
import { saveTip } from "~/lib/panel/tip-editor.server";
import { AUDITED_TIP_FIELDS } from "~/lib/panel/tip-audit.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/tip-publish";

export function loader(args: Route.LoaderArgs): Promise<TipEditorView> {
  return loadTipEditor(args);
}

export const action = defineAdminAction({
  name: "tip.publish",
  auditedFields: AUDITED_TIP_FIELDS,
  run: (args: Route.ActionArgs) => saveTip(args, "publish"),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

// Solo se pinta sin JavaScript: con él, el botón envía sin salir del editor.
export default function TipPublish({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  // Cambiar de tip vuelve a montar el formulario con sus textos.
  return (
    <TipEditorScreen
      key={loaderData.tipId}
      {...loaderData}
      initialOutcome={withoutUnsent(actionData)}
    />
  );
}
