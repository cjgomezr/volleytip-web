export interface ShareableTip {
  readonly title: string;
  readonly url: string;
}

/** Lo que el navegador ofrece para compartir: cualquiera de los dos puede
 * faltar. */
export interface ShareCapabilities {
  readonly share?: (data: ShareData) => Promise<void>;
  readonly writeText?: (text: string) => Promise<void>;
}

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

function isCancellation(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function copyAddress(
  url: string,
  writeText: ShareCapabilities["writeText"],
): Promise<ShareOutcome> {
  if (writeText === undefined) return "failed";
  try {
    await writeText(url);
    return "copied";
  } catch {
    // Sin permiso para copiar no hay más que intentar: la página lo avisa.
    return "failed";
  }
}

/** Comparte el tip con el menú nativo y, si no lo hay o falla, copia su
 * dirección. Cancelar el menú es un resultado normal, no un error. */
export async function shareTip(
  { title, url }: ShareableTip,
  { share, writeText }: ShareCapabilities,
): Promise<ShareOutcome> {
  if (share !== undefined) {
    try {
      await share({ title, url });
      return "shared";
    } catch (error) {
      if (isCancellation(error)) return "cancelled";
    }
  }
  return copyAddress(url, writeText);
}

/** Las capacidades del navegador de ahora, si existen. */
export function readBrowserCapabilities(): ShareCapabilities {
  const share =
    typeof navigator.share === "function"
      ? (data: ShareData) => navigator.share(data)
      : undefined;
  const writeText =
    typeof navigator.clipboard?.writeText === "function"
      ? (text: string) => navigator.clipboard.writeText(text)
      : undefined;
  return { share, writeText };
}
