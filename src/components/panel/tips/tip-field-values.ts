import {
  TIP_FIELD_ERROR_KEYS,
  type TipFieldError,
  type TipSaveOutcome,
} from "~/lib/admin/tip-editor";
import { useTranslate } from "~/lib/i18n/translations-context";

export type TipRejection = Extract<TipSaveOutcome, { status: "invalid" }>;

export interface FieldState {
  /** Lo escrito en un envío rechazado o, sin él, lo guardado. */
  readonly defaultValue: string;
  readonly error: string | undefined;
}

/** El valor y el error de un campo del editor. */
export function useFieldState(
  rejected: TipRejection | undefined,
): (
  name: string,
  options: { stored: string; maxLength?: number },
) => FieldState {
  const translateError = useErrorText();
  return (name, { stored, maxLength }) => ({
    defaultValue: rejected?.values[name] ?? stored,
    error: translateError(rejected?.fieldErrors[name], maxLength),
  });
}

/** El texto de un error, o nada si no hay. */
export function useErrorText(): (
  error: TipFieldError | undefined,
  maxLength?: number,
) => string | undefined {
  const translate = useTranslate();
  return (error, maxLength = 0) => {
    if (error === undefined) return undefined;
    return error === "tooLong"
      ? translate("panel.tips.editor.error.tooLong", { max: maxLength })
      : translate(TIP_FIELD_ERROR_KEYS[error]);
  };
}
