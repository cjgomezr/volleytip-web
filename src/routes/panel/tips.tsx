import type { ReactElement } from "react";

import { TipListScreen } from "~/components/panel/tips/tip-list-screen";
import { parseTipListQuery, type TipListView } from "~/lib/admin/tips";
import { getRequestLanguage } from "~/lib/i18n/languages";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { readTipList } from "~/lib/panel/tips-reader.server";

import type { Route } from "./+types/tips";

export function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<TipListView> {
  return readTipList(context.get(panelSessionContext).client, {
    query: parseTipListQuery(new URL(request.url).searchParams),
    language: getRequestLanguage(request),
  });
}

export default function Tips({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <TipListScreen {...loaderData} />;
}
