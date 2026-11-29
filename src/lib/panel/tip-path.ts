import { SUPPORTED_LANGUAGES } from "../i18n/languages";
import { findPageAtPath } from "../i18n/page-path";
import { PANEL_PAGES, type PanelPageId } from "../i18n/panel-pages";

const TIP_PAGES: readonly PanelPageId[] = [
  "adminTips",
  "adminTipNew",
  "adminTip",
];

/** Dice si la dirección es de los tips del panel, en cualquier idioma. */
export function isTipPath(pathname: string): boolean {
  const match = findPageAtPath(pathname, PANEL_PAGES, SUPPORTED_LANGUAGES);
  return (
    match !== undefined && TIP_PAGES.includes(match.page.id as PanelPageId)
  );
}
