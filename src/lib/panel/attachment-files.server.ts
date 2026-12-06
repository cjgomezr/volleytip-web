// Lo que llega en el campo de adjuntos: se comprueba por su contenido y se le
// pone un nombre limpio (FR-064).

import {
  ATTACHMENT_EXTENSIONS,
  ATTACHMENTS_FIELD,
  findLimitProblems,
  type AttachmentContentType,
  type AttachmentProblem,
} from "../admin/reply-attachments";

const MAX_ORIGINAL_NAME_LENGTH = 255;
const MAX_CLEAN_BASE_LENGTH = 80;
const FALLBACK_NAME = "archivo";
/** Hasta dónde llega la firma más larga (WebP). */
const SIGNATURE_LENGTH = 12;

export interface PreparedAttachment {
  readonly originalName: string;
  readonly storedName: string;
  readonly contentType: AttachmentContentType;
  readonly size: number;
  readonly file: File;
}

export type AttachmentsRead =
  | {
      readonly status: "accepted";
      readonly files: readonly PreparedAttachment[];
    }
  | {
      readonly status: "invalid";
      readonly problems: readonly AttachmentProblem[];
    };

type Signature = readonly (readonly [offset: number, bytes: string])[];

// Los primeros bytes de cada tipo, uno por carácter.
const SIGNATURES: Readonly<Record<AttachmentContentType, Signature>> = {
  "application/pdf": [[0, "%PDF-"]],
  "image/jpeg": [[0, "\xff\xd8\xff"]],
  "image/png": [[0, "\x89PNG\r\n\x1a\n"]],
  "image/webp": [
    [0, "RIFF"],
    [8, "WEBP"],
  ],
};

async function detectContentType(
  file: File,
): Promise<AttachmentContentType | null> {
  const start = new Uint8Array(
    await file.slice(0, SIGNATURE_LENGTH).arrayBuffer(),
  );
  const head = String.fromCharCode(...start);
  const types = Object.keys(SIGNATURES) as AttachmentContentType[];
  return (
    types.find((type) =>
      SIGNATURES[type].every(([offset, bytes]) =>
        head.startsWith(bytes, offset),
      ),
    ) ?? null
  );
}

/** Solo letras sin tilde, cifras, punto, guion y guion bajo, con la extensión
 * de lo que el archivo es. */
export function cleanFileName(
  original: string,
  contentType: AttachmentContentType,
): string {
  const extensions: readonly string[] = ATTACHMENT_EXTENSIONS[contentType];
  const safe = original
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/-{2,}/g, "-")
    .replace(/-*\.-*/g, ".")
    .replace(/^[.-]+|[.-]+$/g, "");
  const dot = safe.lastIndexOf(".");
  const ending = safe.slice(dot + 1).toLowerCase();
  const hasOwnEnding = dot > 0 && extensions.includes(ending);
  const isOnlyEnding = dot < 0 && extensions.includes(ending);
  const base = isOnlyEnding ? "" : hasOwnEnding ? safe.slice(0, dot) : safe;
  const shortBase = base.slice(0, MAX_CLEAN_BASE_LENGTH).replace(/[.-]+$/, "");
  const extension = hasOwnEnding ? ending : extensions[0];
  return `${shortBase || FALLBACK_NAME}.${extension}`;
}

// El nombre se muestra: sin caracteres de control ni los que invierten el
// sentido de la lectura.
function readOriginalName(name: string): string {
  const visible = name.replace(/[\p{Cc}\p{Cf}]+/gu, "").trim();
  const characters = [...visible].slice(0, MAX_ORIGINAL_NAME_LENGTH);
  return characters.join("") || FALLBACK_NAME;
}

async function prepare(
  file: File,
): Promise<PreparedAttachment | AttachmentProblem> {
  const originalName = readOriginalName(file.name);
  if (file.size === 0) return { reason: "empty", name: originalName };
  const contentType = await detectContentType(file);
  if (contentType === null) return { reason: "type", name: originalName };
  return {
    originalName,
    storedName: cleanFileName(originalName, contentType),
    contentType,
    size: file.size,
    file,
  };
}

// Sin nada elegido, el navegador manda un archivo sin nombre y vacío.
function readChosenFiles(formData: FormData): readonly File[] {
  return formData
    .getAll(ATTACHMENTS_FIELD)
    .filter(
      (value): value is File =>
        typeof value !== "string" && (value.name !== "" || value.size > 0),
    );
}

function isProblem(
  item: PreparedAttachment | AttachmentProblem,
): item is AttachmentProblem {
  return "reason" in item;
}

export async function readAttachments(
  formData: FormData,
): Promise<AttachmentsRead> {
  const files = readChosenFiles(formData);
  const limitProblems = findLimitProblems(files);
  // Pasado un límite no se leen: se dice el límite.
  if (limitProblems.length > 0) {
    return { status: "invalid", problems: limitProblems };
  }
  const prepared = await Promise.all(files.map(prepare));
  const problems = prepared.filter(isProblem);
  return problems.length > 0
    ? { status: "invalid", problems }
    : {
        status: "accepted",
        files: prepared.filter(
          (item): item is PreparedAttachment => !isProblem(item),
        ),
      };
}
