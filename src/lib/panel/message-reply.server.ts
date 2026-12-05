// Responder un mensaje (FR-064). La respuesta se guarda antes de enviarla; el
// envío usa una llave derivada de ella, así un doble clic no saca dos correos.

import { randomUUID } from "node:crypto";

import { data, type ActionFunctionArgs } from "react-router";

import {
  REPLY_BODY_FIELD,
  REPLY_KEY_FIELD,
  REPLY_SUBJECT_FIELD,
  type ReplyFormError,
  type ReplyOutcome,
} from "../admin/message-replies";
import { normalizeReplyTemplateField } from "../admin/reply-templates";
import { describeError } from "../email/describe-error";
import { sendEmail, type SendEmailResult } from "../email/send-email.server";
import { isUuid } from "../is-uuid";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import type { AdminActionOutcome } from "./admin-action.server";
import { readMessage, type StoredMessage } from "./messages-inbox.server";
import { panelSessionContext } from "./panel-middleware.server";
import { findFieldError } from "./reply-template-input.server";

const BAD_REQUEST_STATUS = 400;
const NOT_FOUND_STATUS = 404;
const ARCHIVED_RULE = "message_replies_archived_check";
const FOREIGN_KEY_RULE = "message_replies_foreign_key_check";

type Rejection = Extract<ReplyOutcome, { status: "invalid" }>;

interface Submission {
  readonly status: "accepted";
  readonly key: string;
  readonly subject: string;
  readonly body: string;
  readonly values: Readonly<Record<string, string>>;
}

interface SavedReply {
  readonly id: string;
  readonly subject: string;
  readonly body: string;
  readonly is_new: boolean;
}

type ReplyResult = ReturnType<typeof data<ReplyOutcome>>;

type ReplyActionOutcome = AdminActionOutcome<ReplyResult, "reply_id">;

function reject(
  values: Rejection["values"],
  formError: ReplyFormError | null,
  fieldErrors: Rejection["fieldErrors"] = {},
): Rejection {
  return { status: "invalid", values, fieldErrors, formError };
}

function readSubmission(formData: FormData): Submission | Rejection {
  const names = [REPLY_KEY_FIELD, REPLY_SUBJECT_FIELD, REPLY_BODY_FIELD];
  const values = Object.fromEntries(
    names.map((name) => {
      const value = formData.get(name);
      return [name, typeof value === "string" ? value : ""];
    }),
  );
  const key = values[REPLY_KEY_FIELD] ?? "";
  if (!isUuid(key)) return reject(values, "malformed");
  const subject = normalizeReplyTemplateField(
    "subject",
    values[REPLY_SUBJECT_FIELD] ?? "",
  );
  const body = normalizeReplyTemplateField(
    "body",
    values[REPLY_BODY_FIELD] ?? "",
  );
  const subjectError = findFieldError(subject, "subject");
  const bodyError = findFieldError(body, "body");
  if (subjectError !== undefined || bodyError !== undefined) {
    return reject(values, null, {
      ...(subjectError && { subject: subjectError }),
      ...(bodyError && { body: bodyError }),
    });
  }
  return { status: "accepted", key, subject, body, values };
}

async function saveReply(
  client: TypedSupabaseClient,
  messageId: string,
  { key, subject, body }: Submission,
): Promise<SavedReply | "archived" | "malformed"> {
  const { data: saved, error } = await client.rpc("create_message_reply", {
    p_message_id: messageId,
    p_submission_key: key,
    p_subject: subject,
    p_body: body,
  });
  if (error !== null) {
    if (error.message.includes(ARCHIVED_RULE)) return "archived";
    if (error.message.includes(FOREIGN_KEY_RULE)) return "malformed";
    throw new Error(
      `No se pudo guardar la respuesta a ${messageId}: ${error.message}`,
      { cause: error },
    );
  }
  return saved as unknown as SavedReply;
}

// `sendEmail` no lanza por un fallo del envío, pero sí puede antes de
// registrarlo: la respuesta ya está guardada y tiene que quedar con su error.
async function deliverReply(
  message: StoredMessage,
  { id, subject, body }: SavedReply,
): Promise<SendEmailResult> {
  try {
    return await sendEmail({
      template: "reply",
      data: { subject, body },
      to: message.email,
      language: message.locale,
      idempotencyKey: `message-reply:${id}`,
      related: { entity: "message", id: message.id },
    });
  } catch (error) {
    console.error(`No se pudo enviar la respuesta ${id}`, error);
    return { ok: false, emailLogId: null, error: describeError(error) };
  }
}

/** Anota cómo terminó. No lanza: el correo ya salió o ya falló, y quien
 * responde tiene que saber cuál de las dos. */
async function settleReply(
  client: TypedSupabaseClient,
  replyId: string,
  result: SendEmailResult,
): Promise<void> {
  const { error } = await client.rpc("settle_message_reply", {
    p_reply_id: replyId,
    p_status: result.ok ? "sent" : "unsent",
    p_email_log_id: result.emailLogId ?? undefined,
    p_error: result.ok ? undefined : result.error,
  });
  if (error !== null) {
    console.error(
      `No se pudo anotar el envío de la respuesta ${replyId}: ${error.message}`,
    );
  }
}

async function sendSavedReply(
  client: TypedSupabaseClient,
  message: StoredMessage,
  reply: SavedReply,
): Promise<"sent" | "unsent" | "pending"> {
  const result = await deliverReply(message, reply);
  // En cola: otro envío de la misma respuesta todavía no termina.
  if (result.ok && result.status === "queued") return "pending";
  await settleReply(client, reply.id, result);
  return result.ok ? "sent" : "unsent";
}

function refuse(rejection: Rejection): ReplyActionOutcome {
  return {
    result: data<ReplyOutcome>(rejection, { status: BAD_REQUEST_STATUS }),
    change: null,
  };
}

/** El `run` de la acción `message.reply`. */
export async function replyToMessage({
  request,
  context,
  params,
}: ActionFunctionArgs): Promise<ReplyActionOutcome> {
  const { client } = context.get(panelSessionContext);
  const message = await readMessage(client, params.messageId ?? "");
  if (message === null) throw data(null, { status: NOT_FOUND_STATUS });
  const submission = readSubmission(await request.formData());
  if (submission.status === "invalid") return refuse(submission);
  const reply = await saveReply(client, message.id, submission);
  if (typeof reply === "string") {
    return refuse(reject(submission.values, reply));
  }
  // La llave ya era de otro texto: enviarlo en silencio perdería el nuevo.
  if (reply.subject !== submission.subject || reply.body !== submission.body) {
    const rejection = reject(submission.values, "stale");
    return refuse({ ...rejection, nextKey: randomUUID() });
  }
  const status = await sendSavedReply(client, message, reply);
  return {
    result: data<ReplyOutcome>({ status, nextKey: randomUUID() }),
    // Sin asunto ni cuerpo: la bitácora no se puede borrar.
    change: reply.is_new
      ? { entityId: message.id, before: null, after: { reply_id: reply.id } }
      : null,
  };
}
