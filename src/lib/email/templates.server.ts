/**
 * Las plantillas de correo del sitio. Una plantilla nueva declara sus datos en
 * `EmailTemplateData` y su asunto y contenido en `EMAIL_TEMPLATES`; sus textos
 * van en los archivos de traducción.
 */

import { getTranslate } from "../i18n/messages.server";
import type { Language } from "../i18n/languages";
import type { Translate } from "../i18n/translate";
import {
  renderEmailBody,
  type EmailBody,
  type EmailContent,
} from "./email-body";

/** Los datos de cada plantilla. Se guardan en `email_log`, así que solo llevan
 * valores que caben en JSON (un `type`, no una `interface`). */
export type EmailTemplateData = {
  /** Un correo de prueba, el mínimo. */
  readonly sample: { readonly name: string };
};

export type EmailTemplateName = keyof EmailTemplateData;

/** Una plantilla con sus datos: cada nombre solo admite los suyos. */
export type EmailMessage = {
  readonly [Name in EmailTemplateName]: {
    readonly template: Name;
    readonly data: EmailTemplateData[Name];
  };
}[EmailTemplateName];

interface EmailTemplate<Data> {
  subject(data: Data, translate: Translate): string;
  content(data: Data, translate: Translate): EmailContent;
}

const EMAIL_TEMPLATES: {
  readonly [Name in EmailTemplateName]: EmailTemplate<EmailTemplateData[Name]>;
} = {
  sample: {
    subject: (_data, translate) => translate("email.sample.subject"),
    content: ({ name }, translate) => ({
      title: translate("email.sample.title"),
      paragraphs: [
        translate("email.sample.greeting", { name }),
        translate("email.sample.body"),
      ],
    }),
  },
};

export interface RenderedEmail extends EmailBody {
  readonly subject: string;
}

function fillTemplate<Name extends EmailTemplateName>(
  name: Name,
  data: EmailTemplateData[Name],
  language: Language,
): RenderedEmail {
  const translate = getTranslate(language);
  const template: EmailTemplate<EmailTemplateData[Name]> =
    EMAIL_TEMPLATES[name];
  const content = template.content(data, translate);
  return {
    subject: template.subject(data, translate),
    ...renderEmailBody({ language, content }),
  };
}

export function renderEmail(
  { template, data }: EmailMessage,
  language: Language,
): RenderedEmail {
  return fillTemplate(template, data, language);
}
