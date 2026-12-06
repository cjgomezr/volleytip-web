/**
 * Las plantillas de correo del sitio. Una plantilla nueva declara sus datos en
 * `EmailTemplateData` y su asunto, su contenido y sus datos de ejemplo en
 * `EMAIL_TEMPLATES`; sus textos van en los archivos de traducción. El
 * esqueleto lo pone `email-body.ts` y `/dev/correos` la muestra sola.
 */

import type { Language } from "../i18n/languages";
import { getTranslate } from "../i18n/messages.server";
import type { Translate } from "../i18n/translate";
import {
  renderEmailBody,
  type EmailBandVariant,
  type EmailBody,
  type EmailContent,
} from "./email-body";

/** Los datos de cada plantilla. Se guardan en `email_log`, así que solo llevan
 * valores que caben en JSON (un `type`, no una `interface`). */
export type EmailTemplateData = {
  /** Un correo de prueba, con todas las partes del esqueleto. */
  readonly sample: { readonly name: string };
  /** La respuesta del equipo a un mensaje. Texto de una persona. */
  readonly reply: {
    readonly subject: string;
    readonly body: string;
    /** La respuesta cuyos archivos lleva el correo, si tiene. */
    readonly attachmentsOf?: string;
  };
};

export type EmailTemplateName = keyof EmailTemplateData;

/** Una plantilla con sus datos: cada nombre solo admite los suyos. */
export type EmailMessage = {
  readonly [Name in EmailTemplateName]: {
    readonly template: Name;
    readonly data: EmailTemplateData[Name];
  };
}[EmailTemplateName];

/** Lo que una plantilla tiene a mano además de sus datos. */
interface TemplateContext {
  readonly translate: Translate;
  /** El dominio público (`SITE_ORIGIN`), para los enlaces al sitio. */
  readonly siteOrigin: string;
}

interface EmailTemplate<Data> {
  /** Con qué se pinta en `/dev/correos`. Son datos inventados. */
  readonly sampleData: Data;
  subject(data: Data, context: TemplateContext): string;
  content(data: Data, context: TemplateContext): EmailContent;
}

const EMAIL_TEMPLATES: {
  readonly [Name in EmailTemplateName]: EmailTemplate<EmailTemplateData[Name]>;
} = {
  sample: {
    sampleData: { name: "Ana" },
    subject: (_data, { translate }) => translate("email.sample.subject"),
    content: ({ name }, { translate, siteOrigin }) => ({
      band: "lime",
      title: translate("email.sample.title"),
      paragraphs: [
        translate("email.sample.greeting", { name }),
        translate("email.sample.body"),
      ],
      button: { label: translate("email.sample.button"), url: siteOrigin },
    }),
  },
  reply: {
    sampleData: {
      subject: "Re: Camps y VBall Tour",
      body: "Hola Ana,\n\nGracias por escribirnos. Te contamos las fechas apenas se publiquen.\n\nUn saludo,\nEquipo VolleyTip",
    },
    subject: ({ subject }) => subject,
    // El cuerpo va en un solo párrafo: así conserva sus líneas en blanco.
    content: ({ body }, { translate }) => ({
      band: "light",
      title: translate("email.reply.title"),
      paragraphs: [body],
    }),
  },
};

export const EMAIL_TEMPLATE_NAMES = Object.keys(
  EMAIL_TEMPLATES,
) as readonly EmailTemplateName[];

export function isEmailTemplateName(name: string): name is EmailTemplateName {
  return Object.hasOwn(EMAIL_TEMPLATES, name);
}

export interface RenderOptions {
  readonly language: Language;
  readonly siteOrigin: string;
  /** Otra franja que la de la plantilla. Solo la usa la muestra. */
  readonly band?: EmailBandVariant;
}

export interface RenderedEmail extends EmailBody {
  readonly subject: string;
}

function fillTemplate<Name extends EmailTemplateName>(
  name: Name,
  data: EmailTemplateData[Name],
  { language, siteOrigin, band }: RenderOptions,
): RenderedEmail {
  const context = { translate: getTranslate(language), siteOrigin };
  const template: EmailTemplate<EmailTemplateData[Name]> =
    EMAIL_TEMPLATES[name];
  const content = template.content(data, context);
  return {
    subject: template.subject(data, context),
    ...renderEmailBody({
      language,
      siteOrigin,
      content: band === undefined ? content : { ...content, band },
    }),
  };
}

export function renderEmail(
  { template, data }: EmailMessage,
  options: RenderOptions,
): RenderedEmail {
  return fillTemplate(template, data, options);
}

/** Una plantilla con sus datos de ejemplo, como se pediría su envío. */
export function buildSampleMessage(name: EmailTemplateName): EmailMessage {
  // El nombre y los datos salen de la misma entrada del registro, pero el tipo
  // no alcanza a relacionarlos cuando el nombre es la unión de todos.
  return {
    template: name,
    data: EMAIL_TEMPLATES[name].sampleData,
  } as EmailMessage;
}

export function renderSampleEmail(
  name: EmailTemplateName,
  options: RenderOptions,
): RenderedEmail {
  return renderEmail(buildSampleMessage(name), options);
}
