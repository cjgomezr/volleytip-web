import type { PanelPageId } from "../i18n/panel-pages";
import { buildSectionMatcher } from "./section-path";

const FAQ_PAGES: readonly PanelPageId[] = [
  "adminFaqs",
  "adminFaqNew",
  "adminFaq",
  "adminFaqPublish",
  "adminFaqRetire",
  "adminFaqMove",
];

/** Dice si la dirección es de las preguntas frecuentes del panel, en
 * cualquier idioma. */
export const isFaqPath = buildSectionMatcher(FAQ_PAGES);
