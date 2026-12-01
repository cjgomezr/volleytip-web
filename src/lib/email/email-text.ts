/** El mismo correo en texto plano, con las direcciones escritas. */

import { WHATSAPP_URL } from "../social-links";
import type { EmailContent } from "./email-content";
import type { EmailFooter } from "./email-footer";

// Separa el contenido del pie, como la firma de un correo.
const FOOTER_SEPARATOR = "--";

function footerLines({ help, signature, networks }: EmailFooter): string {
  return [
    FOOTER_SEPARATOR,
    help,
    WHATSAPP_URL,
    signature,
    ...networks.map(({ label, url }) => `${label}: ${url}`),
  ].join("\n");
}

export function renderEmailText(
  { title, paragraphs, button }: EmailContent,
  footer: EmailFooter,
): string {
  const action = button === undefined ? [] : [`${button.label}: ${button.url}`];
  return [title, ...paragraphs, ...action, footerLines(footer)].join("\n\n");
}
