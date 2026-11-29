import type { ReactElement } from "react";

import {
  faqBaseField,
  faqField,
  type FaqEditorView,
  type FaqLanguage,
  type FaqPart,
  type FaqSaveOutcome,
} from "~/lib/admin/faqs";
import { useTranslate } from "~/lib/i18n/translations-context";

import { TextAreaField } from "../../text-area-field";
import { TextField } from "../../text-field";
import { LanguageTabs } from "../language-tabs";
import { useSyncedFields } from "./use-synced-fields";

type Rejection = Extract<FaqSaveOutcome, { status: "invalid" }>;

const ANSWER_ROWS = 8;

function hasErrors(code: string, rejected: Rejection | undefined): boolean {
  return (["question", "answer"] as const).some(
    (part) => rejected?.fieldErrors[faqField(part, code)] !== undefined,
  );
}

type FieldsProps = Pick<FaqEditorView, "texts" | "limits"> & {
  readonly language: FaqLanguage;
  readonly rejected: Rejection | undefined;
  readonly submitted: FormData | undefined;
};

function LanguageFields({
  language: { code, name },
  texts,
  limits,
  rejected,
  submitted,
}: FieldsProps): ReactElement {
  const translate = useTranslate();
  // Un envío rechazado sin JavaScript vuelve con la base que traía.
  const readInitialBase = (part: FaqPart): string =>
    rejected?.values[faqBaseField(part, code)] ?? texts[code]?.[part] ?? "";
  const { containerRef, base } = useSyncedFields({
    code,
    stored: texts[code],
    initialBase: {
      question: readInitialBase("question"),
      answer: readInitialBase("answer"),
    },
    submitted,
  });
  const limitText = (part: FaqPart): string =>
    translate("panel.siteTexts.maxLength", { max: limits[part] });
  function describe(part: FaqPart): {
    name: string;
    defaultValue: string;
    hint: string;
    error: string | undefined;
  } {
    const field = faqField(part, code);
    const error = rejected?.fieldErrors[field];
    return {
      name: field,
      defaultValue: rejected?.values[field] ?? texts[code]?.[part] ?? "",
      hint: limitText(part),
      error:
        error === "tooLong"
          ? translate("panel.faqs.error.tooLong", { max: limits[part] })
          : error && translate("panel.faqs.error.required"),
    };
  }
  return (
    <div ref={containerRef} className="flex flex-col gap-4">
      {(["question", "answer"] as const).map((part) => (
        // Con él el servidor sabe qué texto vio esta persona en el campo.
        <input
          key={part}
          type="hidden"
          name={faqBaseField(part, code)}
          value={base[part]}
        />
      ))}
      <TextField
        zone="light"
        label={translate("panel.faqs.editor.question", { language: name })}
        {...describe("question")}
      />
      <TextAreaField
        zone="light"
        rows={ANSWER_ROWS}
        label={translate("panel.faqs.editor.answer", { language: name })}
        {...describe("answer")}
      />
    </div>
  );
}

/** Los campos de una pregunta en cada idioma activo, en pestañas. */
export function FaqLanguageTabs({
  languages,
  rejected,
  ...fields
}: Pick<FaqEditorView, "languages" | "texts" | "limits"> & {
  readonly rejected: Rejection | undefined;
  /** El envío en curso, si hay uno. */
  readonly submitted: FormData | undefined;
}): ReactElement {
  const translate = useTranslate();
  return (
    <LanguageTabs
      idPrefix="faq"
      languages={languages}
      marks={{
        translated: translate("panel.faqs.translated"),
        notTranslated: translate("panel.faqs.notTranslated"),
      }}
      rejected={rejected}
      hasErrors={(code) => hasErrors(code, rejected)}
    >
      {(language) => (
        <LanguageFields language={language} rejected={rejected} {...fields} />
      )}
    </LanguageTabs>
  );
}
