import { useCallback, useMemo } from "react";

import { syncFaqField } from "~/lib/admin/faq-field-sync";
import { faqField, type FaqPart, type FaqText } from "~/lib/admin/faqs";

import {
  useSyncedFields as useSyncedEditorFields,
  type SyncedFields,
} from "../use-synced-fields";

const PARTS = ["question", "answer"] as const satisfies readonly FaqPart[];

interface SyncedFaqFieldsInput {
  readonly code: string;
  /** Lo guardado en ese idioma. */
  readonly stored: FaqText | undefined;
  /** La base con la que nace la pantalla. */
  readonly initialBase: FaqText;
  /** El envío en curso, si hay uno. */
  readonly submitted: FormData | undefined;
}

/** Los campos de un idioma de una pregunta (ver `useSyncedFields`). */
export function useSyncedFields({
  code,
  stored,
  ...input
}: SyncedFaqFieldsInput): SyncedFields<FaqPart> {
  const question = stored?.question ?? "";
  const answer = stored?.answer ?? "";
  return useSyncedEditorFields({
    ...input,
    names: PARTS,
    fieldName: useCallback((part: FaqPart) => faqField(part, code), [code]),
    sync: syncFaqField,
    stored: useMemo(() => ({ question, answer }), [question, answer]),
  });
}
