import type { ReactElement } from "react";
import { data } from "react-router";

import { TipDraftScreen } from "~/components/panel/tips/tip-draft-screen";
import type { TipDraftView } from "~/lib/admin/tips";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { readTipDraft } from "~/lib/panel/tips-reader.server";

import type { Route } from "./+types/tip-edit";

const NOT_FOUND_STATUS = 404;

export async function loader({
  context,
  params,
}: Route.LoaderArgs): Promise<TipDraftView> {
  const tip = await readTipDraft(
    context.get(panelSessionContext).client,
    params.tipId ?? "",
  );
  if (tip === null) throw data(null, { status: NOT_FOUND_STATUS });
  return tip;
}

export default function TipEdit({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <TipDraftScreen {...loaderData} />;
}
