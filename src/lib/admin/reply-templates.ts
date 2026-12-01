import type { MessageKey } from "../i18n/translate";

// Lo que comparten el servidor y las pantallas de "Plantillas de respuesta"
// (FR-064).

/** Los mismos límites que pone la tabla `reply_templates`. */
export const REPLY_TEMPLATE_LIMITS = {
  name: 80,
  subject: 150,
  body: 5000,
} as const;

/** Lo que una plantilla reemplaza por el nombre de quien escribió. */
export const NAME_PLACEHOLDER = "{nombre}";

export type ReplyTemplateField = keyof typeof REPLY_TEMPLATE_LIMITS;

export type ReplyTemplateFields = Readonly<Record<ReplyTemplateField, string>>;

type ReplyText = Pick<ReplyTemplateFields, "subject" | "body">;

/** El asunto y el cuerpo de la respuesta a un mensaje: la plantilla con el
 * nombre de la persona. El nombre entra como texto, sin interpretar nada. */
export function applyReplyTemplate(
  { subject, body }: ReplyText,
  { name }: { readonly name: string },
): ReplyText {
  // Con una función, un `$&` en el nombre no es un patrón de reemplazo.
  const fill = (text: string): string =>
    text.replaceAll(NAME_PLACEHOLDER, () => name);
  return { subject: fill(subject), body: fill(body) };
}

export interface ReplyTemplateRowView {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
}

export interface ReplyTemplateLanguage {
  readonly code: string;
  /** Escrito en su propio idioma. */
  readonly name: string;
}

export interface ReplyTemplateGroupView extends ReplyTemplateLanguage {
  /** En su orden. */
  readonly templates: readonly ReplyTemplateRowView[];
}

export interface ReplyTemplateListView {
  /** Un grupo por idioma, el idioma por defecto primero. */
  readonly groups: readonly ReplyTemplateGroupView[];
  /** La plantilla que se acaba de crear, si hay que avisarlo. */
  readonly createdId: string | null;
}

export interface ReplyTemplateEditorView {
  /** `null` al crear una plantilla. */
  readonly templateId: string | null;
  readonly isActive: boolean | null;
  /** El de la plantilla; al crear, el que viene elegido. */
  readonly locale: string;
  readonly languages: readonly ReplyTemplateLanguage[];
  /** Lo guardado. */
  readonly fields: ReplyTemplateFields;
}

export type ReplyTemplateFieldError = "required" | "tooLong";

export type ReplyTemplateSaveOutcome =
  | { readonly status: "saved" | "unchanged" }
  | {
      readonly status: "invalid";
      /** Lo que se envió, por nombre de campo, para volver a pintarlo. */
      readonly values: Readonly<Record<string, string>>;
      readonly fieldErrors: Readonly<
        Partial<Record<ReplyTemplateField, ReplyTemplateFieldError>>
      >;
      readonly formError: "malformed" | null;
    };

export type ReplyTemplateDirection = "up" | "down";

/** Cómo terminó un botón de la lista. */
export type ReplyTemplateListOutcome =
  | {
      readonly status: "activated" | "deactivated" | "unchanged";
      readonly templateId: string;
    }
  | {
      readonly status: "moved";
      readonly templateId: string;
      readonly direction: ReplyTemplateDirection;
      /** Donde quedó dentro de su idioma, desde 1. */
      readonly position: number;
    }
  | {
      readonly status: "invalid";
      readonly templateId: string;
      readonly error: "malformed";
    };

export const REPLY_TEMPLATE_FIELD_LABEL_KEYS: Readonly<
  Record<ReplyTemplateField, MessageKey>
> = {
  name: "panel.replyTemplates.field.name",
  subject: "panel.replyTemplates.field.subject",
  body: "panel.replyTemplates.field.body",
};

/** La dirección lleva el id de la plantilla recién creada. */
export const CREATED_PARAM = "creada";

export const DIRECTION_FIELD = "direction";

export const LOCALE_FIELD = "locale";
