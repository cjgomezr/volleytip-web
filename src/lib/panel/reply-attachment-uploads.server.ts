// Sube al bucket privado los archivos de una respuesta, antes de guardarla:
// si uno falla, no queda ninguno y la respuesta no llega a existir.

import { randomUUID } from "node:crypto";

import { ATTACHMENTS_BUCKET } from "../email/reply-attachment-files.server";
import { withStorageTimeout } from "../email/storage-timeout.server";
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
async function removePaths(
  client: TypedSupabaseClient,
  paths: readonly string[],
): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { error } = await withStorageTimeout(
      client.storage.from(ATTACHMENTS_BUCKET).remove([...paths]),
    );
    if (error !== null) throw error;
  } catch (error) {
    console.error(
      `Quedaron adjuntos sin respuesta: ${paths.join(", ")}`,
      error,
    );
  }
}

export function removeUploads(
  client: TypedSupabaseClient,
  uploads: readonly UploadedAttachment[],
): Promise<void> {
  return removePaths(
    client,
    uploads.map(({ path }) => path),
  );
}

/** Por qué no subió, o `null` si subió. */
async function uploadFile(
  client: TypedSupabaseClient,
  path: string,
  { file, contentType }: PreparedAttachment,
): Promise<unknown> {
  try {
    const bytes = await file.arrayBuffer();
    const { error } = await withStorageTimeout(
      client.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(path, bytes, { contentType }),
    );
    return error;
  } catch (error) {
    return error;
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
  for (const attachment of files) {
    const { contentType, storedName, originalName, size } = attachment;
    const path = `${messageId}/${randomUUID()}/${storedName}`;
    const failure = await uploadFile(client, path, attachment);
    if (failure !== null) {
      console.error(`No se pudo guardar un adjunto de ${messageId}`, failure);
      // También el que falló: pudo llegar a guardarse sin que lo dijera.
      await removePaths(client, [...uploaded.map((item) => item.path), path]);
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
