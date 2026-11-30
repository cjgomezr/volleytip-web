import type { ReactElement } from "react";

import {
  TIP_TEXT_LABEL_KEYS,
  TIP_TEXT_LIMITS,
  TIP_TEXT_PARTS,
  tipTextField,
  type TipEditorLanguage,
  type TipEditorView,
  type TipTextPart,
} from "~/lib/admin/tip-editor";
import { useTranslate } from "~/lib/i18n/translations-context";

import { TextAreaField } from "../../text-area-field";
import { TextField } from "../../text-field";
import { LanguageTabs } from "../language-tabs";
import { useFieldState, type TipRejection } from "./tip-field-values";
import { TIP_KEY_PARTS, useStoredKeys } from "./use-stored-keys";

const PARAGRAPH_ROWS = 4;

const PARAGRAPHS: readonly TipTextPart[] = ["commonError", "practice"];

type Texts = Pick<TipEditorView, "languages" | "texts"> & {
  readonly rejected: TipRejection | undefined;
  /** Lo que llevaba el último envío, si hubo uno. */
  readonly submitted: FormData | null;
  /** Hay un guardado en curso: las claves no se pueden editar. */
  readonly isSending: boolean;
};

function LanguageFields({
  language: { code, name },
  texts,
  rejected,
  submitted,
  isSending,
}: Pick<Texts, "texts" | "rejected" | "submitted" | "isSending"> & {
  readonly language: TipEditorLanguage;
}): ReactElement {
  const translate = useTranslate();
  const fieldState = useFieldState(rejected);
  const keys = useStoredKeys({ code, stored: texts[code], submitted });
  return (
    <div ref={keys} className="flex flex-col gap-4">
      {TIP_TEXT_PARTS.map((part) => {
        const field = tipTextField(part, code);
        const maxLength = TIP_TEXT_LIMITS[part];
        const Field = PARAGRAPHS.includes(part) ? TextAreaField : TextField;
        return (
          <Field
            key={part}
            zone="light"
            rows={PARAGRAPH_ROWS}
            name={field}
            isReadOnly={isSending && TIP_KEY_PARTS.includes(part)}
            label={translate(TIP_TEXT_LABEL_KEYS[part], { language: name })}
            hint={translate("panel.tips.editor.maxLength", { max: maxLength })}
            {...fieldState(field, {
              stored: texts[code]?.[part] ?? "",
              maxLength,
            })}
          />
        );
      })}
    </div>
  );
}

/** Los textos del tip en cada idioma activo, en pestañas. */
export function TipLanguageFields({
  languages,
  texts,
  rejected,
  submitted,
  isSending,
}: Texts): ReactElement {
  const translate = useTranslate();
  return (
    <LanguageTabs
      idPrefix="tip"
      languages={languages}
      marks={{
        translated: translate("panel.tips.editor.translated"),
        notTranslated: translate("panel.tips.editor.notTranslated"),
      }}
      rejected={rejected}
      hasErrors={(code) =>
        TIP_TEXT_PARTS.some(
          (part) =>
            rejected?.fieldErrors[tipTextField(part, code)] !== undefined,
        )
      }
    >
      {(language) => (
        <LanguageFields
          language={language}
          texts={texts}
          rejected={rejected}
          submitted={submitted}
          isSending={isSending}
        />
      )}
    </LanguageTabs>
  );
}
