import type { LoaderFunctionArgs } from "react-router";

import { parseTipListQuery, type TipListView } from "../admin/tips";
import { getRequestLanguage } from "../i18n/languages";
import { panelSessionContext } from "./panel-middleware.server";
import { readTipList } from "./tips-reader.server";

/** El loader de la lista y de las rutas de los botones de sus filas, que sin
 * JavaScript la vuelven a pintar con sus filtros. */
export function loadTipList({
  request,
  context,
}: LoaderFunctionArgs): Promise<TipListView> {
  return readTipList(context.get(panelSessionContext).client, {
    query: parseTipListQuery(new URL(request.url).searchParams),
    language: getRequestLanguage(request),
  });
}
