import type { PanelPageId } from "../i18n/panel-pages";
import { buildSectionMatcher } from "./section-path";

const TIP_PAGES: readonly PanelPageId[] = [
  "adminTips",
  "adminTipNew",
  "adminTipImport",
  "adminTip",
  "adminTipPublish",
  "adminTipRetire",
  "adminTipFeature",
  "adminTipClassify",
  "adminTipListPublish",
];

/** Dice si la dirección es de los tips del panel, en cualquier idioma. */
export const isTipPath = buildSectionMatcher(TIP_PAGES);
