import type { Language } from "../i18n/languages";

/** Lo que una plantilla pone dentro del correo. Es texto, nunca HTML. */
export interface EmailContent {
  readonly title: string;
  readonly paragraphs: readonly string[];
}

export interface EmailBodyRequest {
  readonly language: Language;
  readonly content: EmailContent;
}

export interface EmailBody {
  readonly html: string;
  readonly text: string;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character] ?? character,
  );
}

/**
 * El cuerpo de un correo, en HTML y en texto. Es el mínimo: el esqueleto
 * común (logo, franja, botón y pie) entra aquí con #164.
 */
export function renderEmailBody({
  language,
  content,
}: EmailBodyRequest): EmailBody {
  const { title, paragraphs } = content;
  const html = [
    "<!doctype html>",
    `<html lang="${language}">`,
    `<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>`,
    "<body>",
    `<h1>${escapeHtml(title)}</h1>`,
    ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    "</body>",
    "</html>",
  ].join("\n");
  return { html, text: [title, ...paragraphs].join("\n\n") };
}
