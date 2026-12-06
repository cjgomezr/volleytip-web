import type { ReplyOutcome } from "~/lib/admin/message-replies";

/** El borrador del formulario de respuesta. */
export interface ReplyDraft {
  /** Cambiarla vacía los campos. */
  readonly fieldsKey: string;
  /** La llave que viaja con el siguiente envío. */
  readonly submissionKey: string;
}

export function startReplyDraft(
  proposedKey: string,
  outcome: ReplyOutcome | undefined,
): ReplyDraft {
  const draft = { fieldsKey: proposedKey, submissionKey: proposedKey };
  if (outcome === undefined) return draft;
  if (outcome.status !== "invalid") return followReplyDraft(draft, outcome);
  // Un rechazo sin JavaScript vuelve con la llave que traía.
  const submissionKey = outcome.nextKey ?? outcome.values.key ?? proposedKey;
  return { ...draft, submissionKey };
}

/** Lo que una respuesta del servidor hace con el borrador: guardada, empieza
 * uno nuevo; rechazada, se conserva lo escrito. */
export function followReplyDraft(
  draft: ReplyDraft,
  outcome: ReplyOutcome,
): ReplyDraft {
  if (outcome.status !== "invalid") {
    return { fieldsKey: outcome.nextKey, submissionKey: outcome.nextKey };
  }
  return outcome.nextKey === undefined
    ? draft
    : { ...draft, submissionKey: outcome.nextKey };
}

/** Elegir una plantilla con texto ya escrito lo pierde: hay que preguntar. */
export function needsConfirmationToReplace(body: string): boolean {
  return body.trim() !== "";
}

/** El campo de archivos: cambiar `key` lo vacía. */
export interface FileField {
  readonly key: number;
  /** El envío no llegó con archivos elegidos: hay que decirlo. */
  readonly areLost: boolean;
  readonly isUnsent: boolean;
  readonly outcome: ReplyOutcome | undefined;
}

// Con estos rechazos el mensaje pide volver a elegirlos.
const EMPTYING_ERRORS: readonly string[] = ["storage", "tooLarge"];

/** Si quedaran elegidos, volver a elegirlos los duplicaría. */
export function followFileField(
  field: FileField,
  next: Pick<FileField, "isUnsent" | "outcome"> & {
    readonly sentFiles: number;
  },
): FileField {
  const { isUnsent, outcome, sentFiles } = next;
  const areLost = isUnsent && sentFiles > 0;
  const isNewRejection =
    outcome !== field.outcome &&
    outcome?.status === "invalid" &&
    EMPTYING_ERRORS.includes(outcome.formError ?? "");
  const isNewLoss = areLost && !field.isUnsent;
  return {
    key: field.key + (isNewLoss || isNewRejection ? 1 : 0),
    areLost,
    isUnsent,
    outcome,
  };
}
