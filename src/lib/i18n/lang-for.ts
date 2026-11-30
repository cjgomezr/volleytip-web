import type { Language } from "./languages";

/** El atributo `lang` de un texto. Solo hace falta cuando cayó al español
 * dentro de una página en otro idioma: así el lector de pantalla lo pronuncia
 * bien. */
export function langFor(
  textLanguage: Language,
  pageLanguage: Language,
): Language | undefined {
  return textLanguage === pageLanguage ? undefined : textLanguage;
}
