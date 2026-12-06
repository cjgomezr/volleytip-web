/**
 * Los archivos de las respuestas, en su bucket privado (FR-064). El panel los
 * sube y los retira con la sesión de un admin; el envío y sus reintentos los
 * leen con la llave de servicio.
 */

import type { TypedSupabaseClient } from "../supabase/typed-client";
import type { EmailAttachment } from "./email-transport";
import { withStorageTimeout } from "./storage-timeout.server";

export const ATTACHMENTS_BUCKET = "message-attachments";

/** Los archivos de una respuesta, en su orden. Lanza si falta alguno: un
 * correo no sale incompleto. */
export async function loadReplyAttachments(
  client: TypedSupabaseClient,
  replyId: string,
): Promise<readonly EmailAttachment[]> {
  const { data, error } = await client
    .from("message_attachments")
    .select("path, stored_name, content_type")
    .eq("reply_id", replyId)
    .order("position", { ascending: true });
  if (error !== null) {
    throw new Error(`No se pudieron leer los adjuntos: ${error.message}`, {
      cause: error,
    });
  }
  if (data.length === 0) {
    throw new Error(`La respuesta ${replyId} ya no tiene sus adjuntos.`);
  }
  return Promise.all(
    data.map(async ({ path, stored_name, content_type }) => {
      const file = await withStorageTimeout(
        client.storage.from(ATTACHMENTS_BUCKET).download(path),
      );
      if (file.error !== null) {
        throw new Error(
          `No se pudo leer el adjunto ${stored_name}: ${file.error.message}`,
          { cause: file.error },
        );
      }
      return {
        filename: stored_name,
        contentType: content_type,
        content: Buffer.from(await file.data.arrayBuffer()),
      };
    }),
  );
}
