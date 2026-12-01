import type { ReactElement } from "react";

import { TipListScreen } from "~/components/panel/tips/tip-list-screen";
import type { TipListView } from "~/lib/admin/tips";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { loadTipList } from "~/lib/panel/load-tip-list.server";
import { AUDITED_TIP_FIELDS } from "~/lib/panel/tip-audit.server";
import { classifyListedTip } from "~/lib/panel/tip-list-actions.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/tip-list-publish";

export function loader(args: Route.LoaderArgs): Promise<TipListView> {
  return loadTipList(args);
}

// Se llama como en el editor: la bitácora no distingue desde dónde se hizo.
export const action = defineAdminAction({
  name: "tip.publish",
  auditedFields: AUDITED_TIP_FIELDS,
  run: (args: Route.ActionArgs) => classifyListedTip(args, "publish"),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

// Solo se pinta sin JavaScript: con él, la fila envía sin salir de la lista.
export default function TipListPublish({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  return (
    <TipListScreen {...loaderData} initialOutcome={withoutUnsent(actionData)} />
  );
}
