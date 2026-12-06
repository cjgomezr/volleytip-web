// La descarga de un adjunto (FR-064). El archivo no tiene dirección pública:
// a un admin con sesión se le da un enlace firmado que vence.

import { data, redirect, type LoaderFunctionArgs } from "react-router";

import { ATTACHMENTS_BUCKET } from "../email/reply-attachment-files.server";
import { isUuid } from "../is-uuid";
import {
  panelSessionContext,
  verifyAdminMember,
} from "./panel-middleware.server";

const NOT_FOUND_STATUS = 404;
/** Lo que dura el enlace: lo justo para que empiece la descarga. */
export const DOWNLOAD_LINK_SECONDS = 120;

export async function redirectToAttachment({
  request,
  context,
  params,
}: LoaderFunctionArgs): Promise<Response> {
  const { client } = context.get(panelSessionContext);
  await verifyAdminMember(request, client);
  const { messageId = "", attachmentId = "" } = params;
  if (!isUuid(messageId) || !isUuid(attachmentId)) {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  const { data: attachment, error } = await client
    .from("message_attachments")
    .select("path, stored_name, reply:message_replies!inner(message_id)")
    .eq("id", attachmentId)
    .eq("reply.message_id", messageId)
    .maybeSingle();
  if (error !== null) {
    throw new Error(`No se pudo leer el adjunto: ${error.message}`, {
      cause: error,
    });
  }
  if (attachment === null) throw data(null, { status: NOT_FOUND_STATUS });
  const link = await client.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(attachment.path, DOWNLOAD_LINK_SECONDS, {
      download: attachment.stored_name,
    });
  if (link.error !== null) {
    throw new Error(`No se pudo firmar la descarga: ${link.error.message}`, {
      cause: link.error,
    });
  }
  return redirect(link.data.signedUrl);
}
