/**
 * Los valores de marca de un correo. Un cliente de correo no lee variables de
 * CSS, así que los colores se toman del `@theme` de `src/app.css` y se
 * escriben en cada estilo en línea. Un token nuevo va primero a
 * `design-system.md`.
 */

import stylesheet from "../../app.css?raw";

export function readThemeColor(css: string, token: string): string {
  const declaration = new RegExp(`--color-${token}:\\s*(#[0-9a-f]{3,8});`, "i");
  const value = declaration.exec(css)?.[1];
  if (value === undefined) {
    throw new Error(`El tema de src/app.css no tiene el color "${token}".`);
  }
  return value;
}

function themeColor(token: string): string {
  return readThemeColor(stylesheet, token);
}

export const EMAIL_COLORS = {
  night: themeColor("brand-night"),
  red: themeColor("brand-red"),
  lime: themeColor("brand-lime"),
  mist: themeColor("brand-mist"),
  mutedText: themeColor("ink-subtle"),
  surface: themeColor("surface-light"),
  footer: themeColor("line-light"),
} as const;

// Sin hojas de estilo externas no se pueden cargar las fuentes de marca: quien
// no las tenga instaladas ve la siguiente de la lista.
export const EMAIL_FONTS = {
  display: "Anton,Impact,'Arial Narrow',sans-serif",
  body: "Archivo,Arial,Helvetica,sans-serif",
} as const;
