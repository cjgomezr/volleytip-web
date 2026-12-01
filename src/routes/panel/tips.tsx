import type { ReactElement } from "react";

import { TipListScreen } from "~/components/panel/tips/tip-list-screen";
import type { TipListView } from "~/lib/admin/tips";
import { loadTipList } from "~/lib/panel/load-tip-list.server";

import type { Route } from "./+types/tips";

export function loader(args: Route.LoaderArgs): Promise<TipListView> {
  return loadTipList(args);
}

export default function Tips({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <TipListScreen {...loaderData} />;
}
