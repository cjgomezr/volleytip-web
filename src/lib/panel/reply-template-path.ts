import type { PanelPageId } from "../i18n/panel-pages";
import { buildSectionMatcher } from "./section-path";

const REPLY_TEMPLATE_PAGES: readonly PanelPageId[] = [
  "adminReplyTemplates",
  "adminReplyTemplateNew",
  "adminReplyTemplate",
  "adminReplyTemplateMove",
  "adminReplyTemplateActivate",
  "adminReplyTemplateDeactivate",
];

/** Dice si la dirección es de las plantillas de respuesta del panel, en
 * cualquier idioma. */
export const isReplyTemplatePath = buildSectionMatcher(REPLY_TEMPLATE_PAGES);
