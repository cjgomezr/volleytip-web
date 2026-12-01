import {
  LOCALE_FIELD,
  REPLY_TEMPLATE_LIMITS,
  type ReplyTemplateField,
  type ReplyTemplateFieldError,
  type ReplyTemplateFields,
  type ReplyTemplateSaveOutcome,
} from "../admin/reply-templates";
import { normalizeMultilineText, normalizeText } from "../admin/site-texts";

// La validación de lo que envía el editor de una plantilla.

const FIELDS = ["name", "subject", "body"] as const;

const NORMALIZERS: Readonly<
  Record<ReplyTemplateField, (text: string) => string>
> = {
  name: normalizeText,
  subject: normalizeText,
  body: normalizeMultilineText,
};

export type ReplyTemplateRejection = Extract<
  ReplyTemplateSaveOutcome,
  { status: "invalid" }
>;

export type ReplyTemplateSubmission =
  | {
      readonly status: "accepted";
      /** Los textos como se guardan. */
      readonly fields: ReplyTemplateFields;
      /** El idioma elegido. Vacío al editar: no se lee. */
      readonly locale: string;
    }
  | ReplyTemplateRejection;

function readValues(
  formData: FormData,
  names: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = formData.get(name);
      return typeof value === "string" ? [[name, value] as const] : [];
    }),
  );
}

// Por caracteres y no por unidades de UTF-16: un emoji cuenta uno. Se mide lo
// limpio, saltos incluidos: es lo que se guarda.
function findFieldError(
  text: string,
  field: ReplyTemplateField,
): ReplyTemplateFieldError | undefined {
  if (text === "") return "required";
  return [...text].length > REPLY_TEMPLATE_LIMITS[field]
    ? "tooLong"
    : undefined;
}

function normalizeFields(
  values: Readonly<Record<string, string>>,
): ReplyTemplateFields {
  const read = (field: ReplyTemplateField): string =>
    NORMALIZERS[field](values[field] ?? "");
  return { name: read("name"), subject: read("subject"), body: read("body") };
}

/** `codes`, solo al crear: los idiomas entre los que se puede elegir. Al
 * editar el idioma no se lee. */
export function readReplyTemplateSubmission(
  formData: FormData,
  { codes }: { readonly codes?: readonly string[] } = {},
): ReplyTemplateSubmission {
  const names: readonly string[] =
    codes === undefined ? FIELDS : [...FIELDS, LOCALE_FIELD];
  const values = readValues(formData, names);
  const locale = values[LOCALE_FIELD] ?? "";
  // Un campo que no llega no es un campo vacío.
  const isComplete = Object.keys(values).length === names.length;
  if (!isComplete || (codes !== undefined && !codes.includes(locale))) {
    return {
      status: "invalid",
      values,
      fieldErrors: {},
      formError: "malformed",
    };
  }
  const fields = normalizeFields(values);
  const fieldErrors = Object.fromEntries(
    FIELDS.flatMap((field) => {
      const error = findFieldError(fields[field], field);
      return error ? [[field, error] as const] : [];
    }),
  );
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "invalid", values, fieldErrors, formError: null };
  }
  return { status: "accepted", fields, locale };
}
