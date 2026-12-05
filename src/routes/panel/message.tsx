import type { ReactElement } from "react";

import { MessageScreen } from "~/components/panel/messages/message-screen";
import type { MessageView } from "~/lib/admin/messages";
import { loadMessageView } from "~/lib/panel/load-message-view.server";

import type { Route } from "./+types/message";

export function loader(args: Route.LoaderArgs): Promise<MessageView> {
  return loadMessageView(args);
}

export default function PanelMessage({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <MessageScreen {...loaderData} />;
}
