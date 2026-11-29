import { SUPPORTED_LANGUAGES } from "../i18n/languages";
import { findPageAtPath } from "../i18n/page-path";
import { PANEL_PAGES, type PanelPageId } from "../i18n/panel-pages";

/** La función que dice si una dirección es de una sección del panel, formada
 * por esas páginas, en cualquier idioma. */
export function buildSectionMatcher(
  pages: readonly PanelPageId[],
): (pathname: string) => boolean {
  return (pathname) => {
    const match = findPageAtPath(pathname, PANEL_PAGES, SUPPORTED_LANGUAGES);
    return match !== undefined && pages.includes(match.page.id as PanelPageId);
  };
}
