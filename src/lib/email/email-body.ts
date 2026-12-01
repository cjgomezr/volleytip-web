/**
 * La plantilla común de los correos (FR-068): arma el HTML y el texto plano de
 * cualquier contenido. Una plantilla nueva solo declara su contenido en
 * `templates.server.ts`.
 */

import type { Language } from "../i18n/languages";
import { getTranslate } from "../i18n/messages.server";
import type { EmailContent } from "./email-content";
import { buildEmailFooter } from "./email-footer";
import { renderEmailHtml } from "./email-html";
import { renderEmailText } from "./email-text";

export {
  EMAIL_BAND_VARIANTS,
  type EmailBandVariant,
  type EmailContent,
} from "./email-content";

export interface EmailBodyRequest {
  readonly language: Language;
  readonly content: EmailContent;
  /** El dominio público (`SITE_ORIGIN`): de ahí sale la dirección del logo. */
  readonly siteOrigin: string;
}

export interface EmailBody {
  readonly html: string;
  readonly text: string;
}

const BUTTON_PROTOCOLS: readonly string[] = ["http:", "https:"];

/** Un enlace relativo no abre desde un correo, y otro protocolo no es una
 * página: la plantilla está mal y el envío debe fallar. */
function checkButtonUrl({ button }: EmailContent): void {
  if (button === undefined) return;
  const parsed = URL.parse(button.url);
  if (parsed === null || !BUTTON_PROTOCOLS.includes(parsed.protocol)) {
    throw new Error(
      // Sin la dirección: el error se guarda en `email_log` y un enlace puede
      // llevar un dato privado.
      "La dirección del botón no es una URL http o https completa.",
    );
  }
}

export function renderEmailBody({
  language,
  content,
  siteOrigin,
}: EmailBodyRequest): EmailBody {
  checkButtonUrl(content);
  const footer = buildEmailFooter(getTranslate(language));
  return {
    html: renderEmailHtml({ language, content, footer, siteOrigin }),
    text: renderEmailText(content, footer),
  };
}
