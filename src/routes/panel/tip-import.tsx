import type { ReactElement } from "react";

import { TipImportScreen } from "~/components/panel/tips/tip-import-screen";
import type { TipImportView } from "~/lib/admin/tip-import";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { readTipImport } from "~/lib/panel/tip-import-reader.server";
import { importTips } from "~/lib/panel/tip-importer.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/tip-import";

export function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<TipImportView> {
  return readTipImport(context.get(panelSessionContext).client, request);
}

export const action = defineAdminAction({
  name: "tip.import",
  auditedFields: ["created_count", "tip_ids"],
  run: (args: Route.ActionArgs) => importTips(args),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

export default function TipImport({
  loaderData,
  actionData,
}: Route.ComponentProps): ReactElement {
  return (
    <TipImportScreen
      view={loaderData}
      initialOutcome={withoutUnsent(actionData)}
    />
  );
}
