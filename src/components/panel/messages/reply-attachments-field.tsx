import { useId, useRef, useState, type ReactElement } from "react";

import type { ReplyOutcome } from "~/lib/admin/message-replies";
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENTS_FIELD,
  findDeclaredProblems,
  formatFileSize,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENTS_MB,
  shortenFileName,
  type AttachmentProblem,
} from "~/lib/admin/reply-attachments";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";

import { getButtonLinkClassName } from "../../button";
import { FieldErrorIcon } from "../../field-error-icon";

// El selector es el del navegador: se usa con teclado y funciona sin
// JavaScript. Su botón toma el aspecto de los del panel.
const INPUT_STYLES =
  "block w-full min-w-0 rounded-control border-2 bg-surface-light p-2 text-[16px] text-brand-night file:mr-3 file:min-h-[44px] file:cursor-pointer file:rounded-pill file:border-2 file:border-solid file:border-brand-night file:bg-surface-light file:px-4 file:font-bold file:text-brand-night focus-visible:outline-brand-night";

function useDescribeProblem(): (problem: AttachmentProblem) => string {
  const translate = useTranslate();
  return (problem) => {
    switch (problem.reason) {
      case "type":
        return translate("panel.messages.reply.attachments.error.type", {
          name: shortenFileName(problem.name),
        });
      case "empty":
        return translate("panel.messages.reply.attachments.error.empty", {
          name: shortenFileName(problem.name),
        });
      case "count":
        return translate("panel.messages.reply.attachments.error.count", {
          files: MAX_ATTACHMENTS,
        });
      case "size":
        return translate("panel.messages.reply.attachments.error.size", {
          size: MAX_ATTACHMENTS_MB,
        });
    }
  };
}

function ChosenFiles({
  files,
  onRemove,
}: {
  readonly files: readonly File[];
  readonly onRemove: (index: number) => void;
}): ReactElement | null {
  const translate = useTranslate();
  const language = useLanguage();
  if (files.length === 0) return null;
  return (
    <ul
      data-chosen-files
      className="mt-3 mb-0 flex list-none flex-col gap-2 p-0"
    >
      {files.map((file, index) => (
        <li
          // El mismo archivo se puede elegir dos veces.
          key={`${String(index)}:${file.name}:${String(file.size)}`}
          className="flex items-center justify-between gap-3 rounded-control bg-brand-mist px-3 py-1.5"
        >
          <span className="min-w-0 text-[15px] leading-[1.5] [overflow-wrap:anywhere]">
            <strong>{shortenFileName(file.name)}</strong>
            {" · "}
            {formatFileSize(file.size, language)}
          </span>
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={translate(
              "panel.messages.reply.attachments.removeFile",
              { name: shortenFileName(file.name) },
            )}
            className={`shrink-0 cursor-pointer ${getButtonLinkClassName("secondary", "light")}`}
          >
            {translate("panel.messages.reply.attachments.remove")}
          </button>
        </li>
      ))}
    </ul>
  );
}

// Lo que dijo el servidor vale hasta que se cambia la selección.
function useChosenFiles(outcome: ReplyOutcome | undefined): {
  readonly files: readonly File[];
  readonly problems: readonly AttachmentProblem[];
  /** La persona ya tocó la selección. */
  readonly hasChanged: boolean;
  readonly choose: (files: readonly File[]) => void;
} {
  const [state, setState] = useState<{
    readonly files: readonly File[];
    readonly changedAfter: ReplyOutcome | undefined | null;
  }>({ files: [], changedAfter: null });
  const rejected = outcome?.status === "invalid" ? outcome : undefined;
  const isServerAnswerCurrent = state.changedAfter !== outcome;
  const ownProblems = findDeclaredProblems(state.files);
  const serverProblems = isServerAnswerCurrent
    ? (rejected?.attachmentProblems ?? [])
    : [];
  return {
    files: state.files,
    hasChanged: state.changedAfter !== null,
    problems: ownProblems.length > 0 ? ownProblems : serverProblems,
    choose: (files) => setState({ files, changedAfter: outcome }),
  };
}

export interface ReplyAttachmentsFieldProps {
  /** Lo que respondió el servidor al último envío. */
  readonly outcome: ReplyOutcome | undefined;
}

/** Los archivos de la respuesta: elegirlos, verlos y quitarlos. */
export function ReplyAttachmentsField({
  outcome,
}: ReplyAttachmentsFieldProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const describe = useDescribeProblem();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { files, problems, hasChanged, choose } = useChosenFiles(outcome);
  const hasError = problems.length > 0;

  // El campo es el que se envía: su selección tiene que ser la que se ve.
  function select(next: readonly File[]): void {
    const transfer = new DataTransfer();
    for (const file of next) transfer.items.add(file);
    if (input.current) input.current.files = transfer.files;
    choose(next);
  }

  function remove(index: number): void {
    select(files.filter((_file, position) => position !== index));
    // El botón pulsado ya no está.
    input.current?.focus();
  }

  const total = files.reduce((sum, { size }) => sum + size, 0);
  return (
    <div className="w-full min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-bold">
        {translate("panel.messages.reply.attachments.label")}
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        name={ATTACHMENTS_FIELD}
        multiple
        accept={ATTACHMENT_ACCEPT}
        onChange={(event) =>
          // Elegir otra vez suma a lo que ya estaba.
          select([...files, ...(event.currentTarget.files ?? [])])
        }
        aria-invalid={hasError ? "true" : undefined}
        aria-describedby={`${id}-hint ${id}-status`}
        className={`${INPUT_STYLES} ${hasError ? "border-brand-red-deep" : "border-brand-night"}`}
      />
      <p id={`${id}-hint`} className="mt-2 mb-0 text-[13px] text-ink-subtle">
        {translate("panel.messages.reply.attachments.hint", {
          files: MAX_ATTACHMENTS,
          size: MAX_ATTACHMENTS_MB,
        })}
      </p>
      <ChosenFiles files={files} onRemove={remove} />
      {/* La región existe siempre, para que un lector de pantalla anuncie el
          cambio. */}
      <div id={`${id}-status`} role="status">
        {hasChanged && files.length === 0 ? (
          <p className="mt-2 mb-0 text-[14px] leading-[1.5]">
            {translate("panel.messages.reply.attachments.none")}
          </p>
        ) : null}
        {files.length === 0 ? null : (
          <p className="mt-2 mb-0 text-[14px] leading-[1.5]">
            {translate("panel.messages.reply.attachments.chosen", {
              count: files.length,
              size: formatFileSize(total, language),
            })}
          </p>
        )}
        {problems.map((problem, index) => (
          <p
            // Dos archivos pueden llamarse igual y fallar por lo mismo.
            key={`${String(index)}:${problem.reason}`}
            data-attachment-error
            className="mt-2 mb-0 flex items-start gap-2 text-[14px] font-semibold text-brand-red-deep"
          >
            <FieldErrorIcon />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {describe(problem)}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}
