/**
 * El esqueleto en HTML (mockup `Correos.png`): logo, franja, contenido, un
 * botón y pie. Solo tablas y estilos en línea, que es lo que entienden los
 * clientes de correo.
 */

import type { Language } from "../i18n/languages";
import { WHATSAPP_NUMBER, WHATSAPP_URL } from "../social-links";
import type {
  EmailBandVariant,
  EmailButton,
  EmailContent,
} from "./email-content";
import type { EmailFooter } from "./email-footer";
import { EMAIL_COLORS, EMAIL_FONTS } from "./email-theme";

export interface EmailDocument {
  readonly language: Language;
  readonly content: EmailContent;
  readonly footer: EmailFooter;
  readonly siteOrigin: string;
}

const LOGO_PATH = "/brand/wordmark.png";
// Lo que se lee cuando el cliente no carga la imagen.
const LOGO_ALT = "volleytip";
const LOGO_WIDTH = 116;
const LOGO_HEIGHT = 22;

interface BandColors {
  readonly background: string;
  readonly text: string;
}

const BAND_COLORS: Readonly<Record<EmailBandVariant, BandColors>> = {
  lime: { background: EMAIL_COLORS.lime, text: EMAIL_COLORS.night },
  red: { background: EMAIL_COLORS.red, text: EMAIL_COLORS.night },
  night: { background: EMAIL_COLORS.night, text: EMAIL_COLORS.mist },
  light: { background: EMAIL_COLORS.mist, text: EMAIL_COLORS.night },
};

// Una palabra sin espacios (un correo, una dirección) se parte en vez de
// ensanchar el correo en un celular.
const WRAP_LONG_WORDS = "word-break:break-word;overflow-wrap:anywhere;";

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

const TABLE_ATTRIBUTES =
  'role="presentation" cellpadding="0" cellspacing="0" border="0"';

function fullWidthTable(style: string, rows: string): string {
  return `<table ${TABLE_ATTRIBUTES} width="100%" style="width:100%;${style}">${rows}</table>`;
}

/** Una fila del correo. El color va también en `bgcolor`, para los clientes
 * que ignoran el estilo. */
function row(background: string, style: string, inner: string): string {
  return `<tr><td bgcolor="${background}" style="background-color:${background};${style}">${inner}</td></tr>`;
}

function logoRow(siteOrigin: string): string {
  const source = escapeHtml(new URL(LOGO_PATH, siteOrigin).href);
  const style = `display:block;border:0;width:${LOGO_WIDTH}px;height:${LOGO_HEIGHT}px;color:${EMAIL_COLORS.mist};font-size:18px;font-weight:700;line-height:${LOGO_HEIGHT}px;`;
  return row(
    EMAIL_COLORS.night,
    "padding:20px 28px;border-radius:16px 16px 0 0;",
    `<img src="${source}" alt="${LOGO_ALT}" width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" style="${style}">`,
  );
}

function bandRow({ band, title }: EmailContent): string {
  const { background, text } = BAND_COLORS[band];
  const style = `margin:0;color:${text};font-family:${EMAIL_FONTS.display};font-size:40px;font-weight:400;line-height:1.15;text-transform:uppercase;`;
  return row(
    background,
    `padding:28px;${WRAP_LONG_WORDS}`,
    `<h1 style="${style}">${escapeHtml(title)}</h1>`,
  );
}

function paragraph(text: string, index: number): string {
  const margin = index === 0 ? "0" : "14px 0 0";
  // Con `<br>`, no todos los clientes respetan `white-space`.
  const lines = escapeHtml(text).replace(/\r?\n/g, "<br>");
  return `<p style="margin:${margin};">${lines}</p>`;
}

/** Va en su propia tabla: así el fondo rojo no ocupa todo el ancho. */
function buttonTable({ label, url }: EmailButton): string {
  const linkStyle = `display:inline-block;padding:14px 28px;border-radius:999px;color:${EMAIL_COLORS.night};font-weight:700;text-decoration:none;`;
  const link = `<a href="${escapeHtml(url)}" style="${linkStyle}">${escapeHtml(label)}</a>`;
  const cell = row(EMAIL_COLORS.red, "border-radius:999px;", link);
  return `<table ${TABLE_ATTRIBUTES} style="margin-top:24px;border-collapse:separate;">${cell}</table>`;
}

function contentRow({ paragraphs, button }: EmailContent): string {
  const text = paragraphs.map(paragraph).join("\n");
  return row(
    EMAIL_COLORS.surface,
    `padding:28px;font-size:16px;line-height:1.6;${WRAP_LONG_WORDS}`,
    button === undefined ? text : `${text}\n${buttonTable(button)}`,
  );
}

function footerLink(url: string, label: string, extraStyle = ""): string {
  return `<a href="${escapeHtml(url)}" style="color:${EMAIL_COLORS.mutedText};text-decoration:underline;${extraStyle}">${escapeHtml(label)}</a>`;
}

function footerRow({ help, signature, networks }: EmailFooter): string {
  // La frase se traduce entera y el número se vuelve enlace después.
  const linkedHelp = escapeHtml(help).replace(
    WHATSAPP_NUMBER,
    // El número no se parte en dos líneas en un celular.
    footerLink(WHATSAPP_URL, WHATSAPP_NUMBER, "white-space:nowrap;"),
  );
  const links = networks.map(({ url, label }) => footerLink(url, label));
  const signatureLine = [escapeHtml(signature), ...links].join(" · ");
  return row(
    EMAIL_COLORS.footer,
    `padding:20px 28px;border-radius:0 0 16px 16px;color:${EMAIL_COLORS.mutedText};font-size:13px;line-height:1.6;`,
    `${linkedHelp}<br>${signatureLine}`,
  );
}

function card({ content, footer, siteOrigin }: EmailDocument): string {
  const rows = [
    logoRow(siteOrigin),
    bandRow(content),
    contentRow(content),
    footerRow(footer),
  ].join("\n");
  const style = `max-width:600px;table-layout:fixed;border-collapse:separate;text-align:left;color:${EMAIL_COLORS.night};font-family:${EMAIL_FONTS.body};`;
  // Outlook de escritorio no entiende `max-width`: recibe una tabla de 600px.
  return [
    `<!--[if mso]><table ${TABLE_ATTRIBUTES} width="600"><tr><td><![endif]-->`,
    fullWidthTable(style, rows),
    "<!--[if mso]></td></tr></table><![endif]-->",
  ].join("\n");
}

export function renderEmailHtml(email: EmailDocument): string {
  const { language, content } = email;
  const page = fullWidthTable(
    `background-color:${EMAIL_COLORS.mist};`,
    `<tr><td align="center" style="padding:24px 12px;">\n${card(email)}\n</td></tr>`,
  );
  return [
    "<!doctype html>",
    `<html lang="${language}">`,
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(content.title)}</title></head>`,
    `<body style="margin:0;padding:0;background-color:${EMAIL_COLORS.mist};">`,
    page,
    "</body>",
    "</html>",
  ].join("\n");
}
