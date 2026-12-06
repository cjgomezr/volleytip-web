// Lee el formulario de una respuesta sin dejar que una petición enorme ocupe
// la memoria del servidor.

import { MAX_ATTACHMENTS_BYTES } from "../admin/reply-attachments";

/** Holgado sobre el límite de los archivos: una petición que se pasa por poco
 * se lee, para decir cuál es el límite y conservar el texto. */
export const MAX_REPLY_REQUEST_BYTES = MAX_ATTACHMENTS_BYTES * 2.5;

/** `null` si la petición es más grande de lo que se lee. */
export async function readReplyFormData(
  request: Request,
): Promise<FormData | null> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  // Se consume entera aunque sobre: cortar la conexión se vería como un fallo
  // de red y no como esta respuesta.
  const reader = request.body?.getReader();
  let part = await reader?.read();
  while (reader && part && !part.done) {
    size += part.value.byteLength;
    if (size <= MAX_REPLY_REQUEST_BYTES) chunks.push(part.value);
    else chunks.length = 0;
    part = await reader.read();
  }
  if (size > MAX_REPLY_REQUEST_BYTES) return null;
  const headers = {
    "Content-Type": request.headers.get("Content-Type") ?? "",
  };
  return new Response(new Blob(chunks), { headers }).formData();
}
