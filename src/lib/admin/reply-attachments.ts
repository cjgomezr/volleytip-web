// Los adjuntos de una respuesta (FR-064): los límites y lo que comparten el
// servidor y la pantalla. Llega al navegador: no importa nada de `.server`.

import type { Language } from "../i18n/languages";

export const ATTACHMENTS_FIELD = "attachments";
export const MAX_ATTACHMENTS = 5;
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = BYTES_PER_KB * BYTES_PER_KB;
export const MAX_ATTACHMENTS_MB = 10;
/** El total de una respuesta, no el de cada archivo. */
export const MAX_ATTACHMENTS_BYTES = MAX_ATTACHMENTS_MB * BYTES_PER_MB;
/** Con cuánto se recorta un nombre en pantalla. */
const SHOWN_NAME_LENGTH = 48;

/** Los tipos que se admiten y sus extensiones; la primera es la que se pone. */
export const ATTACHMENT_EXTENSIONS = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
} as const;

export type AttachmentContentType = keyof typeof ATTACHMENT_EXTENSIONS;

const EXTENSIONS: readonly string[] = Object.values(
  ATTACHMENT_EXTENSIONS,
).flat();

/** El `accept` del campo: solo guía al selector, no comprueba nada. */
export const ATTACHMENT_ACCEPT = [
  ...EXTENSIONS.map((extension) => `.${extension}`),
  ...Object.keys(ATTACHMENT_EXTENSIONS),
].join(",");

export type AttachmentProblem =
  | { readonly reason: "type" | "empty"; readonly name: string }
  | { readonly reason: "count" | "size" };

/** Cuántos son y cuánto pesan juntos. */
export function findLimitProblems(
  files: readonly { readonly size: number }[],
): readonly AttachmentProblem[] {
  const total = files.reduce((sum, { size }) => sum + size, 0);
  const problems: AttachmentProblem[] = [];
  if (files.length > MAX_ATTACHMENTS) problems.push({ reason: "count" });
  if (total > MAX_ATTACHMENTS_BYTES) problems.push({ reason: "size" });
  return problems;
}

function hasAllowedExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return EXTENSIONS.some((extension) => lower.endsWith(`.${extension}`));
}

/** Lo que se puede decir en el navegador, antes de enviar. El tipo de verdad
 * lo comprueba el servidor con el contenido. */
export function findDeclaredProblems(
  files: readonly {
    readonly name: string;
    readonly size: number;
    /** El que dice el navegador. */
    readonly type?: string;
  }[],
): readonly AttachmentProblem[] {
  const perFile = files.flatMap(({ name, size, type }): AttachmentProblem[] => {
    // Basta la extensión o el tipo: no se corta lo que el servidor aceptaría.
    const isDeclared =
      hasAllowedExtension(name) ||
      Object.hasOwn(ATTACHMENT_EXTENSIONS, type ?? "");
    if (!isDeclared) return [{ reason: "type", name }];
    return size === 0 ? [{ reason: "empty", name }] : [];
  });
  return [...perFile, ...findLimitProblems(files)];
}

/** El nombre recortado, con su extensión a la vista. */
export function shortenFileName(name: string): string {
  const characters = [...name];
  if (characters.length <= SHOWN_NAME_LENGTH) return name;
  const extension = /\.[a-z0-9]{1,5}$/i.exec(name)?.[0] ?? "";
  const start = characters.slice(0, SHOWN_NAME_LENGTH - extension.length - 1);
  return `${start.join("")}…${extension}`;
}

export function formatFileSize(bytes: number, language: Language): string {
  const isLarge = bytes >= BYTES_PER_MB;
  return new Intl.NumberFormat(language, {
    style: "unit",
    unit: isLarge ? "megabyte" : "kilobyte",
    maximumFractionDigits: isLarge ? 1 : 0,
  }).format(isLarge ? bytes / BYTES_PER_MB : Math.ceil(bytes / BYTES_PER_KB));
}
