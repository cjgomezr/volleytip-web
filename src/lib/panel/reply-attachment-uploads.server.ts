// Sube al bucket privado los archivos de una respuesta, antes de guardarla:
// si uno falla, no queda ninguno y la respuesta no llega a existir.

import { randomUUID } from "node:crypto";

import { ATTACHMENTS_BUCKET } from "../email/reply-attachment-files.server";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import type { PreparedAttachment } from "./attachment-files.server";

/** Un archivo ya subido, como lo recibe `create_message_reply` (un `type`, no
 * una `interface`: viaja como JSON). */
export type UploadedAttachment = {
  readonly original_name: string;
  readonly stored_name: string;
  readonly content_type: string;
  readonly size_bytes: number;
  readonly path: string;
};

/** No lanza: un archivo suelto en un bucket privado no lo ve nadie de fuera,
 * y quien responde necesita saber qué pasó con su respuesta. */
export async function removeUploads(
  client: TypedSupabaseClient,
  uploads: readonly UploadedAttachment[],
): Promise<void> {
  if (uploads.length === 0) return;
  const paths = uploads.map(({ path }) => path);
  const { error } = await client.storage.from(ATTACHMENTS_BUCKET).remove(paths);
  if (error !== null) {
    console.error(
      `Quedaron adjuntos sin respuesta: ${paths.join(", ")}`,
      error,
    );
  }
}

/** `null` si alguno no se pudo guardar; los que alcanzaron a subir se
 * retiran. */
export async function uploadAttachments(
  client: TypedSupabaseClient,
  messageId: string,
  files: readonly PreparedAttachment[],
): Promise<readonly UploadedAttachment[] | null> {
  const uploaded: UploadedAttachment[] = [];
  for (const { file, contentType, storedName, originalName, size } of files) {
    const path = `${messageId}/${randomUUID()}/${storedName}`;
    const { error } = await client.storage
      .from(ATTACHMENTS_BUCKET)
      .upload(path, await file.arrayBuffer(), { contentType });
    if (error !== null) {
      console.error(`No se pudo guardar un adjunto de ${messageId}`, error);
      await removeUploads(client, uploaded);
      return null;
    }
    uploaded.push({
      original_name: originalName,
      stored_name: storedName,
      content_type: contentType,
      size_bytes: size,
      path,
    });
  }
  return uploaded;
}
