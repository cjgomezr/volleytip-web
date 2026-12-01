import type { ReactElement } from "react";

import { ReplyTemplateListScreen } from "~/components/panel/reply-templates/reply-template-list-screen";
import type { ReplyTemplateListView } from "~/lib/admin/reply-templates";
import { loadReplyTemplateList } from "~/lib/panel/reply-templates-reader.server";

import type { Route } from "./+types/reply-templates";

// El fallo de un botón de la lista llega aquí: el envío es de esta ruta.
export function loader(args: Route.LoaderArgs): Promise<ReplyTemplateListView> {
  return loadReplyTemplateList(args);
}

export default function ReplyTemplates({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <ReplyTemplateListScreen {...loaderData} />;
}
