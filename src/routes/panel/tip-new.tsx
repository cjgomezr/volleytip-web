import type { ReactElement } from "react";

import { TipNewScreen } from "~/components/panel/tips/tip-new-screen";
import { defineAdminAction } from "~/lib/panel/admin-action.server";
import { createTip } from "~/lib/panel/tip-creator.server";
import {
  sendPanelForm,
  withoutUnsent,
  type PanelSubmission,
} from "~/lib/panel/unsent-submission";

import type { Route } from "./+types/tip-new";

export const action = defineAdminAction({
  name: "tip.create",
  auditedFields: ["status", "slug", "translations"],
  run: (args: Route.ActionArgs) => createTip(args),
});

// Sin red, el envío se responde en el navegador y la pantalla no cambia.
export function clientAction({
  serverAction,
}: Route.ClientActionArgs): PanelSubmission<
  Awaited<ReturnType<typeof serverAction>>
> {
  return sendPanelForm(() => serverAction());
}

export default function TipNew({
  actionData,
}: Route.ComponentProps): ReactElement {
  return <TipNewScreen initialOutcome={withoutUnsent(actionData)} />;
}
