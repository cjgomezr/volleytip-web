// La conversación de un mensaje: lo que comparten el servidor y la pantalla.
// Llega al navegador: no importa nada de `.server`.

import type { MessageKey } from "../i18n/translate";
import type { AttachmentProblem } from "./reply-attachments";
import type { ReplyTemplateFieldError } from "./reply-templates";

export type ReplyDelivery =
  "sent" | "delivered" | "bounced" | "unsent" | "pending";

export interface ReplyView {
  readonly id: string;
  /** Nulo si no se sabe quién. */
  readonly author: string | null;
  readonly dateTime: string;
  readonly date: string;
  readonly subject: string;
  /** Texto de una persona: se pinta como texto, nunca como HTML. */
  readonly body: string;
  readonly delivery: ReplyDelivery;
  /** Por qué no salió, si no salió. */
  readonly error: string | null;
  /** La tarea de correos la volverá a intentar. */
  readonly willRetry: boolean;
  readonly attachments: readonly ReplyAttachmentView[];
}

export interface ReplyAttachmentView {
  readonly id: string;
  /** El nombre original, recortado. */
  readonly name: string;
  readonly size: string;
  /** La descarga: pide sesión de admin y da un enlace que vence. */
  readonly href: string;
}

/** Una plantilla lista para usarse en este mensaje. */
export interface ReplyTemplateChoice {
  readonly id: string;
  readonly name: string;
  readonly subject: string;
  readonly body: string;
}

export interface ReplyFormView {
  /** El asunto propuesto. */
  readonly subject: string;
  readonly templates: readonly ReplyTemplateChoice[];
  /** Enviar dos veces con la misma llave deja una sola respuesta. */
  readonly submissionKey: string;
}

/** El asunto que se propone, con el nombre del motivo. */
export const REPLY_SUBJECT_KEY =
  "panel.messages.reply.subject" satisfies MessageKey;

export const REPLY_OUTCOME_KEYS: Readonly<
  Record<Exclude<ReplyOutcome["status"], "invalid">, MessageKey>
> = {
  sent: "panel.messages.reply.outcome.sent",
  unsent: "panel.messages.reply.outcome.unsent",
  pending: "panel.messages.reply.outcome.pending",
};

export const REPLY_SUBJECT_FIELD = "subject";
export const REPLY_BODY_FIELD = "body";
export const REPLY_KEY_FIELD = "key";

export type ReplyField = "subject" | "body";

export type ReplyFormError =
  "malformed" | "stale" | "archived" | "storage" | "tooLarge";

export type ReplyOutcome =
  | {
      readonly status: "sent" | "unsent" | "pending";
      /** La llave de la respuesta que se escriba después. */
      readonly nextKey: string;
    }
  | {
      readonly status: "invalid";
      /** Lo que se envió, por nombre de campo, para volver a pintarlo. */
      readonly values: Readonly<Record<string, string>>;
      readonly fieldErrors: Readonly<
        Partial<Record<ReplyField, ReplyTemplateFieldError>>
      >;
      readonly formError: ReplyFormError | null;
      /** Los archivos que no se aceptaron y por qué. */
      readonly attachmentProblems?: readonly AttachmentProblem[];
      /** Con `stale`: la llave para enviar lo escrito como otra respuesta. */
      readonly nextKey?: string;
    };

export const REPLY_FORM_ERROR_KEYS: Readonly<
  Record<ReplyFormError, MessageKey>
> = {
  malformed: "panel.messages.reply.error.malformed",
  stale: "panel.messages.reply.error.stale",
  archived: "panel.messages.reply.error.archived",
  storage: "panel.messages.reply.error.storage",
  tooLarge: "panel.messages.reply.error.tooLarge",
};

export const REPLY_DELIVERY_LABEL_KEYS: Readonly<
  Record<ReplyDelivery, MessageKey>
> = {
  sent: "panel.messages.reply.delivery.sent",
  delivered: "panel.messages.reply.delivery.delivered",
  bounced: "panel.messages.reply.delivery.bounced",
  unsent: "panel.messages.reply.delivery.unsent",
  pending: "panel.messages.reply.delivery.pending",
};
