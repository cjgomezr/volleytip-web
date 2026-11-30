import type { Language } from "./i18n/languages";
import { buildPagePath, type PageDeclaration } from "./i18n/page-path";
import { findLanguage } from "./i18n/pages";
import type { MessageKey } from "./i18n/translate";

interface MenuEntryDefinition {
  /** El `id` que debe tener su página en el mapa de páginas. */
  readonly id: string;
  readonly labelKey: MessageKey;
}

// El orden de FR-002. Es la lista completa: una entrada se pinta cuando su
// página entra al mapa de páginas, así que agregar una página es solo darle
// el `id` de su entrada aquí.
export const MENU_ENTRIES = [
  { id: "tips", labelKey: "header.menu.tips" },
  { id: "camps", labelKey: "header.menu.camps" },
  { id: "vballTour", labelKey: "header.menu.vballTour" },
  { id: "shop", labelKey: "header.menu.shop" },
  { id: "app", labelKey: "header.menu.app" },
  { id: "about", labelKey: "header.menu.about" },
] as const satisfies readonly MenuEntryDefinition[];

export interface MenuEntry extends MenuEntryDefinition {
  readonly href: string;
}

// Las páginas que cuelgan de una entrada del menú sin ser la suya.
const SECTION_BY_PAGE: Readonly<Partial<Record<string, string>>> = {
  tip: "tips",
};

/** El `aria-current` de una entrada: `page` en su propia página, `true` en
 * una página de su sección y nada fuera de ella. */
export function getEntryCurrent(
  entryId: string,
  pageId: string | undefined,
): "page" | "true" | undefined {
  if (pageId === undefined) return undefined;
  if (pageId === entryId) return "page";
  return SECTION_BY_PAGE[pageId] === entryId ? "true" : undefined;
}

/** Las entradas del menú cuya página existe, en el orden de FR-002. */
export function getMenuEntries(
  pages: readonly PageDeclaration[],
  language: Language,
): MenuEntry[] {
  const languageDefinition = findLanguage(language);
  return MENU_ENTRIES.flatMap((entry) => {
    const page = pages.find((candidate) => candidate.id === entry.id);
    return page === undefined
      ? []
      : [{ ...entry, href: buildPagePath(page, languageDefinition) }];
  });
}
