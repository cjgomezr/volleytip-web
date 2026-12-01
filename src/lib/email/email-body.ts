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

export function renderEmailBody({
  language,
  content,
  siteOrigin,
}: EmailBodyRequest): EmailBody {
  const footer = buildEmailFooter(getTranslate(language));
  return {
    html: renderEmailHtml({ language, content, footer, siteOrigin }),
    text: renderEmailText(content, footer),
  };
}
