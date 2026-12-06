// Responder un mensaje (FR-064). La respuesta se guarda antes de enviarla; el
// envío usa una llave derivada de ella, así un doble clic no saca dos correos.
// Sus archivos se suben primero y quedan guardados con ella, o no queda nada.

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
import {
  readAttachments,
  type PreparedAttachment,
} from "./attachment-files.server";
import { readMessage, type StoredMessage } from "./messages-inbox.server";
import { panelSessionContext } from "./panel-middleware.server";
import {
  removeUploads,
  uploadAttachments,
  type UploadedAttachment,
} from "./reply-attachment-uploads.server";
import { readReplyFormData } from "./reply-request.server";
import { findFieldError } from "./reply-template-input.server";

const BAD_REQUEST_STATUS = 400;
const NOT_FOUND_STATUS = 404;
const TOO_LARGE_STATUS = 413;
const SERVER_ERROR_STATUS = 500;
const ARCHIVED_RULE = "message_replies_archived_check";
const FOREIGN_KEY_RULE = "message_replies_foreign_key_check";

type Rejection = Extract<ReplyOutcome, { status: "invalid" }>;

interface Submission {
  readonly status: "accepted";
  readonly key: string;
  readonly subject: string;
  readonly body: string;
  readonly values: Readonly<Record<string, string>>;
  readonly files: readonly PreparedAttachment[];
}

type SavedAttachment = Pick<UploadedAttachment, "original_name" | "size_bytes">;

interface SavedReply {
  readonly id: string;
  readonly subject: string;
  readonly body: string;
  readonly attachments: readonly SavedAttachment[];
  readonly is_new: boolean;
}

type ReplyResult = ReturnType<typeof data<ReplyOutcome>>;

type ReplyActionOutcome = AdminActionOutcome<
  ReplyResult,
  "reply_id" | "attachment_count"
>;

function reject(
  values: Rejection["values"],
  formError: ReplyFormError | null,
  fieldErrors: Rejection["fieldErrors"] = {},
): Rejection {
  return { status: "invalid", values, fieldErrors, formError };
}

async function readSubmission(
  formData: FormData,
): Promise<Submission | Rejection> {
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
  const attachments = await readAttachments(formData);
  const fieldErrors = {
    ...(subjectError && { subject: subjectError }),
    ...(bodyError && { body: bodyError }),
  };
  if (attachments.status === "invalid") {
    const rejection = reject(values, null, fieldErrors);
    return { ...rejection, attachmentProblems: attachments.problems };
  }
  if (subjectError !== undefined || bodyError !== undefined) {
    return reject(values, null, fieldErrors);
  }
  const { files } = attachments;
  return { status: "accepted", key, subject, body, values, files };
}

async function saveReply(
  client: TypedSupabaseClient,
  messageId: string,
  { key, subject, body }: Submission,
  uploads: readonly UploadedAttachment[],
): Promise<SavedReply | "archived" | "malformed"> {
  const { data: saved, error } = await client.rpc("create_message_reply", {
    p_message_id: messageId,
    p_submission_key: key,
    p_subject: subject,
    p_body: body,
    // Sin archivos no se manda: la base pone la lista vacía.
    ...(uploads.length > 0 && { p_attachments: [...uploads] }),
  });
  if (error !== null) {
    // Con código, la base deshizo todo. Sin él la respuesta pudo quedar
    // guardada, y sus archivos hacen falta.
    if (error.code) await removeUploads(client, uploads);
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
  { id, subject, body, attachments }: SavedReply,
): Promise<SendEmailResult> {
  try {
    return await sendEmail({
      template: "reply",
      data: {
        subject,
        body,
        ...(attachments.length > 0 && { attachmentsOf: id }),
      },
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

function refuse(
  rejection: Rejection,
  status: number = BAD_REQUEST_STATUS,
): ReplyActionOutcome {
  return {
    result: data<ReplyOutcome>(rejection, { status }),
    change: null,
  };
}

function describeFiles(files: readonly SavedAttachment[]): string {
  return JSON.stringify(
    files.map((file) => [file.original_name, file.size_bytes]),
  );
}

// La llave ya era de otro texto o de otros archivos: enviarlo en silencio
// perdería lo nuevo.
function isStale(reply: SavedReply, submission: Submission): boolean {
  const sent = submission.files.map((file) => ({
    original_name: file.originalName,
    size_bytes: file.size,
  }));
  return (
    reply.subject !== submission.subject ||
    reply.body !== submission.body ||
    describeFiles(reply.attachments) !== describeFiles(sent)
  );
}

/** Sube los archivos y guarda la respuesta con ellos, o dice por qué no. */
async function storeReply(
  client: TypedSupabaseClient,
  messageId: string,
  submission: Submission,
): Promise<SavedReply | "archived" | "malformed" | "storage"> {
  const uploads = await uploadAttachments(client, messageId, submission.files);
  if (uploads === null) return "storage";
  const reply = await saveReply(client, messageId, submission, uploads);
  // La respuesta ya existía con sus archivos: estos sobran.
  if (typeof reply !== "string" && !reply.is_new) {
    await removeUploads(client, uploads);
  }
  return reply;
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
  const formData = await readReplyFormData(request);
  if (formData === null) {
    return refuse(reject({}, "tooLarge"), TOO_LARGE_STATUS);
  }
  const submission = await readSubmission(formData);
  if (submission.status === "invalid") return refuse(submission);
  const reply = await storeReply(client, message.id, submission);
  if (typeof reply === "string") {
    const status = reply === "storage" ? SERVER_ERROR_STATUS : undefined;
    return refuse(reject(submission.values, reply), status);
  }
  if (isStale(reply, submission)) {
    const rejection = reject(submission.values, "stale");
    return refuse({ ...rejection, nextKey: randomUUID() });
  }
  const status = await sendSavedReply(client, message, reply);
  return {
    result: data<ReplyOutcome>({ status, nextKey: randomUUID() }),
    // Sin asunto, cuerpo ni nombres de archivo: la bitácora no se puede
    // borrar.
    change: reply.is_new
      ? {
          entityId: message.id,
          before: null,
          after: {
            reply_id: reply.id,
            attachment_count: reply.attachments.length,
          },
        }
      : null,
  };
}
