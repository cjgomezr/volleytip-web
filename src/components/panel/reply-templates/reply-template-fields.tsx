import { useState, type ReactElement } from "react";

import {
  LOCALE_FIELD,
  NAME_PLACEHOLDER,
  REPLY_TEMPLATE_FIELD_LABEL_KEYS,
  REPLY_TEMPLATE_FIELDS,
  REPLY_TEMPLATE_LIMITS,
  replyTemplateBaseField,
  syncReplyTemplateField,
  type ReplyTemplateEditorView,
  type ReplyTemplateField,
  type ReplyTemplateSaveOutcome,
} from "~/lib/admin/reply-templates";
import { useTranslate } from "~/lib/i18n/translations-context";

import { SelectField } from "../../select-field";
import { TextAreaField } from "../../text-area-field";
import { TextField } from "../../text-field";
import { useSyncedFields } from "../use-synced-fields";

const BODY_ROWS = 10;

const fieldName = (field: ReplyTemplateField): string => field;

type Rejected = Extract<ReplyTemplateSaveOutcome, { status: "invalid" }>;

type ReplyTemplateFieldsProps = Pick<
  ReplyTemplateEditorView,
  "templateId" | "locale" | "languages" | "fields"
> & {
  readonly rejected: Rejected | undefined;
  /** El envío en curso, si hay uno. */
  readonly submitted: FormData | undefined;
};

// Se elige solo al crear: después se muestra y no se envía.
function LanguageChoice({
  templateId,
  locale,
  languages,
  rejected,
}: Pick<
  ReplyTemplateFieldsProps,
  "templateId" | "locale" | "languages" | "rejected"
>): ReactElement {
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

function useFieldErrorText(
  rejected: Rejected | undefined,
): (field: ReplyTemplateField) => string | undefined {
  const translate = useTranslate();
  return (field) => {
    const error = rejected?.fieldErrors[field];
    if (error === undefined) return undefined;
    return error === "required"
      ? translate("panel.replyTemplates.error.required")
      : translate("panel.replyTemplates.error.tooLong", {
          max: REPLY_TEMPLATE_LIMITS[field],
        });
  };
}

/** Los campos del editor de una plantilla, con lo escrito en un envío
 * rechazado o, sin él, lo guardado. */
export function ReplyTemplateFields({
  fields,
  rejected,
  submitted,
  ...choice
}: ReplyTemplateFieldsProps): ReactElement {
  const translate = useTranslate();
  const errorText = useFieldErrorText(rejected);
  // Con qué nace la pantalla. Después los campos los pone al día
  // `useSyncedFields`: si React cambiara su valor inicial, los que la persona
  // no tocó se moverían antes de saber qué había visto.
  const [initial] = useState(() => {
    const read = (
      name: (field: ReplyTemplateField) => string,
    ): Record<ReplyTemplateField, string> => ({
      name: rejected?.values[name("name")] ?? fields.name,
      subject: rejected?.values[name("subject")] ?? fields.subject,
      body: rejected?.values[name("body")] ?? fields.body,
    });
    // Un envío rechazado sin JavaScript vuelve con la base que traía.
    return { values: read(fieldName), base: read(replyTemplateBaseField) };
  });
  const { containerRef, base } = useSyncedFields({
    names: REPLY_TEMPLATE_FIELDS,
    fieldName,
    sync: syncReplyTemplateField,
    stored: fields,
    initialBase: initial.base,
    submitted,
  });
  const describe = (
    field: ReplyTemplateField,
  ): Parameters<typeof TextField>[0] => ({
    label: translate(REPLY_TEMPLATE_FIELD_LABEL_KEYS[field]),
    name: field,
    zone: "light",
    isRequired: true,
    defaultValue: initial.values[field],
    error: errorText(field),
  });
  const limitHint = (field: ReplyTemplateField): string =>
    translate("panel.replyTemplates.hint.limit", {
      max: REPLY_TEMPLATE_LIMITS[field],
    });
  return (
    <div ref={containerRef} className="mt-5 flex flex-col gap-4">
      {choice.templateId === null
        ? null
        : REPLY_TEMPLATE_FIELDS.map((field) => (
            <input
              key={field}
              type="hidden"
              name={replyTemplateBaseField(field)}
              value={base[field]}
            />
          ))}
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
