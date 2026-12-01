import type { ReactElement } from "react";

import {
  LOCALE_FIELD,
  NAME_PLACEHOLDER,
  REPLY_TEMPLATE_FIELD_LABEL_KEYS,
  REPLY_TEMPLATE_LIMITS,
  type ReplyTemplateEditorView,
  type ReplyTemplateField,
  type ReplyTemplateSaveOutcome,
} from "~/lib/admin/reply-templates";
import { useTranslate } from "~/lib/i18n/translations-context";

import { SelectField } from "../../select-field";
import { TextAreaField } from "../../text-area-field";
import { TextField } from "../../text-field";
import { useFieldErrorText } from "../editor-section";

const BODY_ROWS = 10;

type Rejected = Extract<ReplyTemplateSaveOutcome, { status: "invalid" }>;

type ReplyTemplateFieldsProps = Pick<
  ReplyTemplateEditorView,
  "templateId" | "locale" | "languages" | "fields"
> & { readonly rejected: Rejected | undefined };

// Se elige solo al crear: después se muestra y no se envía.
function LanguageChoice({
  templateId,
  locale,
  languages,
  rejected,
}: Omit<ReplyTemplateFieldsProps, "fields">): ReactElement {
  const translate = useTranslate();
  if (templateId === null) {
    return (
      <SelectField
        label={translate("panel.replyTemplates.editor.language")}
        name={LOCALE_FIELD}
        zone="light"
        options={languages.map(({ code, name }) => ({
          value: code,
          label: name,
        }))}
        defaultValue={rejected?.values[LOCALE_FIELD] ?? locale}
      />
    );
  }
  const language = languages.find(({ code }) => code === locale);
  return (
    <p data-template-language className="m-0 text-[14px] font-bold">
      {translate("panel.replyTemplates.editor.fixedLanguage", {
        language: language?.name ?? locale,
      })}
    </p>
  );
}

/** Los campos del editor de una plantilla, con lo escrito en un envío
 * rechazado o, sin él, lo guardado. */
export function ReplyTemplateFields({
  fields,
  rejected,
  ...choice
}: ReplyTemplateFieldsProps): ReactElement {
  const translate = useTranslate();
  const errorText = useFieldErrorText();
  const describe = (
    field: ReplyTemplateField,
  ): Parameters<typeof TextField>[0] => ({
    label: translate(REPLY_TEMPLATE_FIELD_LABEL_KEYS[field]),
    name: field,
    zone: "light" as const,
    isRequired: true,
    defaultValue: rejected?.values[field] ?? fields[field],
    error: errorText(
      rejected?.fieldErrors[field],
      REPLY_TEMPLATE_LIMITS[field],
    ),
  });
  const limitHint = (field: ReplyTemplateField): string =>
    translate("panel.replyTemplates.hint.limit", {
      max: REPLY_TEMPLATE_LIMITS[field],
    });
  return (
    <div className="mt-5 flex flex-col gap-4">
      <TextField {...describe("name")} hint={limitHint("name")} />
      <LanguageChoice {...choice} rejected={rejected} />
      <TextField {...describe("subject")} hint={limitHint("subject")} />
      <TextAreaField
        {...describe("body")}
        rows={BODY_ROWS}
        hint={translate("panel.replyTemplates.hint.body", {
          placeholder: NAME_PLACEHOLDER,
          max: REPLY_TEMPLATE_LIMITS.body,
        })}
      />
    </div>
  );
}
