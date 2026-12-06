// Archivos mínimos de cada tipo, con los primeros bytes que lo identifican.

function bytesOf(
  ...parts: readonly (string | readonly number[])[]
): Uint8Array<ArrayBuffer> {
  return new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string"
        ? [...part].map((character) => character.charCodeAt(0))
        : [...part],
    ),
  );
}

export const PDF_BYTES = bytesOf("%PDF-1.7\n%%EOF\n");
export const JPEG_BYTES = bytesOf([0xff, 0xd8, 0xff, 0xe0], "JFIF");
export const PNG_BYTES = bytesOf([0x89], "PNG\r\n", [0x1a], "\n", "IHDR");
export const WEBP_BYTES = bytesOf("RIFF", [4, 0, 0, 0], "WEBPVP8 ");
/** El comienzo de un ejecutable de Windows. */
export const EXECUTABLE_BYTES = bytesOf("MZ", [0x90, 0, 3, 0, 0, 0]);
