import {
  LOCALE_FIELD,
  normalizeReplyTemplateField,
  REPLY_TEMPLATE_FIELDS,
  REPLY_TEMPLATE_LIMITS,
  replyTemplateBaseField,
  type ReplyTemplateField,
  type ReplyTemplateFieldError,
  type ReplyTemplateFields,
  type ReplyTemplateSaveOutcome,
} from "../admin/reply-templates";

// La validación de lo que envía el editor de una plantilla.

export type ReplyTemplateRejection = Extract<
  ReplyTemplateSaveOutcome,
  { status: "invalid" }
>;

export type ReplyTemplateSubmission =
  | {
      readonly status: "accepted";
      /** Los textos como se guardan. */
      readonly fields: ReplyTemplateFields;
      /** Lo que la pantalla pintó al abrirse, limpio. Vacío al crear. */
      readonly painted: ReplyTemplateFields;
      /** El idioma elegido. Vacío al editar: no se lee. */
      readonly locale: string;
      /** Lo que llegó, tal cual, para volver a pintarlo. */
      readonly values: Readonly<Record<string, string>>;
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
export function findFieldError(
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
  nameOf: (field: ReplyTemplateField) => string = (field) => field,
): ReplyTemplateFields {
  const read = (field: ReplyTemplateField): string =>
    normalizeReplyTemplateField(field, values[nameOf(field)] ?? "");
  return { name: read("name"), subject: read("subject"), body: read("body") };
}

/** `codes`, solo al crear: los idiomas entre los que se puede elegir. Al
 * editar el idioma no se lee y el formulario trae además lo que pintó. */
export function readReplyTemplateSubmission(
  formData: FormData,
  { codes }: { readonly codes?: readonly string[] } = {},
): ReplyTemplateSubmission {
  const names: readonly string[] = [
    ...REPLY_TEMPLATE_FIELDS,
    ...(codes === undefined
      ? REPLY_TEMPLATE_FIELDS.map(replyTemplateBaseField)
      : [LOCALE_FIELD]),
  ];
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
    REPLY_TEMPLATE_FIELDS.flatMap((field) => {
      const error = findFieldError(fields[field], field);
      return error ? [[field, error] as const] : [];
    }),
  );
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "invalid", values, fieldErrors, formError: null };
  }
  const painted = normalizeFields(values, replyTemplateBaseField);
  return { status: "accepted", fields, painted, locale, values };
}
