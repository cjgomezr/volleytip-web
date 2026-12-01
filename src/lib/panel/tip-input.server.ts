import { normalizeMultilineText, normalizeText } from "../admin/site-texts";
import {
  MAX_TIKTOK_URL_LENGTH,
  MAX_TIP_SLUG_LENGTH,
  TIP_FIELDS,
  TIP_TEXT_LIMITS,
  TIP_TEXT_PARTS,
  tipTextField,
  type TipField,
  type TipFieldError,
  type TipTextPart,
} from "../admin/tip-editor";
import { parseSiteDateTimeInput, toSiteDateTimeInput } from "../i18n/format";
import {
  TIP_FUNDAMENTALS,
  TIP_LEVELS,
  TIP_PROMOS,
  type TipFundamental,
  type TipLevel,
  type TipPromo,
} from "../tips";

// La validación de lo que envía el editor de un tip.

// La misma forma que exige la base (`tips_slug_check`).
const SLUG_SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TIKTOK_DOMAIN = "tiktok.com";
const MULTILINE_PARTS: readonly TipTextPart[] = ["commonError", "practice"];

export type FieldValues = Readonly<Record<string, string>>;
export type FieldErrorMap = Readonly<Record<string, TipFieldError>>;

/** Los textos de un idioma como se guardan. */
// Un tipo y no una interfaz: así pasa como JSON a la base.
export type TranslationRow = {
  readonly locale: string;
  readonly title: string;
  readonly achievement: string | null;
  readonly keys: string[];
  readonly common_error: string | null;
  readonly practice: string | null;
};

/** Lo que ya está guardado y decide cómo se lee el envío. */
export interface SubmissionRules {
  /** Los idiomas activos: los campos que el formulario tiene que traer. */
  readonly codes: readonly string[];
  readonly storedSlug: string;
  readonly isSlugLocked: boolean;
  readonly storedPublishedAt: string | null;
  /** Va a quedar publicado: exige título en español, fundamento y nivel. */
  readonly mustBeComplete: boolean;
}

export interface TipSubmission {
  /** Lo que llegó, tal cual, para volver a pintarlo. */
  readonly values: FieldValues;
  readonly slug: string;
  readonly fundamental: TipFundamental | null;
  readonly level: TipLevel | null;
  readonly tiktokUrl: string | null;
  readonly promo: TipPromo | null;
  /** Nulo: el campo llegó vacío. */
  readonly publishedAt: string | null;
  readonly translations: readonly TranslationRow[];
  /** Los idiomas cuyos campos llegaron todos vacíos. */
  readonly removedLocales: readonly string[];
  readonly fieldErrors: FieldErrorMap;
}

export type SubmissionResult =
  | { readonly kind: "read"; readonly submission: TipSubmission }
  /** Faltan campos o traen un valor que el formulario no ofrece. */
  | { readonly kind: "malformed"; readonly values: FieldValues };

function listFieldNames(codes: readonly string[]): string[] {
  const texts = codes.flatMap((code) =>
    TIP_TEXT_PARTS.map((part) => tipTextField(part, code)),
  );
  return [...texts, ...TIP_FIELDS];
}

function readValues(formData: FormData, names: readonly string[]): FieldValues {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = formData.get(name);
      return typeof value === "string" ? [[name, value] as const] : [];
    }),
  );
}

// Por caracteres y no por unidades de UTF-16: un emoji cuenta uno.
function isTooLong(text: string, maxLength: number): boolean {
  return [...text].length > maxLength;
}

interface LanguageInput {
  readonly code: string;
  readonly texts: Readonly<Record<TipTextPart, string>>;
}

function readLanguage(code: string, values: FieldValues): LanguageInput {
  const texts = Object.fromEntries(
    TIP_TEXT_PARTS.map((part) => {
      const typed = values[tipTextField(part, code)] ?? "";
      const normalize = MULTILINE_PARTS.includes(part)
        ? normalizeMultilineText
        : normalizeText;
      return [part, normalize(typed)];
    }),
  ) as Record<TipTextPart, string>;
  return { code, texts };
}

function hasAnyText({ texts }: LanguageInput): boolean {
  return TIP_TEXT_PARTS.some((part) => texts[part] !== "");
}

// Un idioma lleva título o no lleva nada.
function findLanguageErrors(input: LanguageInput): [string, TipFieldError][] {
  const { code, texts } = input;
  const errors = TIP_TEXT_PARTS.filter((part) =>
    isTooLong(texts[part], TIP_TEXT_LIMITS[part]),
  ).map((part): [string, TipFieldError] => [
    tipTextField(part, code),
    "tooLong",
  ]);
  if (texts.title === "" && hasAnyText(input)) {
    errors.push([tipTextField("title", code), "titleRequired"]);
  }
  return errors;
}

function toRow({ code, texts }: LanguageInput): TranslationRow {
  const keys = [texts.key1, texts.key2, texts.key3];
  return {
    locale: code,
    title: texts.title,
    achievement: texts.achievement || null,
    keys: keys.filter((key) => key !== ""),
    common_error: texts.commonError || null,
    practice: texts.practice || null,
  };
}

interface Checked<Value> {
  readonly value: Value;
  readonly error?: TipFieldError;
}

function isTiktokAddress(url: URL): boolean {
  const { protocol, hostname, username, password } = url;
  const isTiktok =
    hostname === TIKTOK_DOMAIN || hostname.endsWith(`.${TIKTOK_DOMAIN}`);
  // Un usuario en la dirección sirve para disfrazar a dónde lleva.
  return protocol === "https:" && isTiktok && username + password === "";
}

function checkTiktokUrl(typed: string): Checked<string | null> {
  const text = typed.trim();
  if (text === "") return { value: null };
  if (isTooLong(text, MAX_TIKTOK_URL_LENGTH)) {
    return { value: null, error: "tooLong" };
  }
  const url = URL.canParse(text) ? new URL(text) : null;
  return url !== null && isTiktokAddress(url)
    ? { value: url.href }
    : { value: null, error: "invalidTiktok" };
}

// La que no se toca pasa como está: `create_tip` puede haberle puesto un
// sufijo que la deja más larga que el límite.
function checkSlug(
  typed: string,
  { storedSlug, isSlugLocked }: SubmissionRules,
): Checked<string> {
  const slug = typed.trim();
  if (slug === storedSlug) return { value: slug };
  if (isSlugLocked) return { value: slug, error: "slugLocked" };
  if (slug === "") return { value: slug, error: "required" };
  if (isTooLong(slug, MAX_TIP_SLUG_LENGTH)) {
    return { value: slug, error: "tooLong" };
  }
  return SLUG_SHAPE.test(slug)
    ? { value: slug }
    : { value: slug, error: "invalidSlug" };
}

// El campo llega hasta el minuto: si no cambió, queda la fecha exacta.
function checkPublishedAt(
  typed: string,
  { storedPublishedAt }: SubmissionRules,
): Checked<string | null> {
  if (typed === "") return { value: null };
  if (
    storedPublishedAt !== null &&
    typed === toSiteDateTimeInput(new Date(storedPublishedAt))
  ) {
    return { value: storedPublishedAt };
  }
  const date = parseSiteDateTimeInput(typed);
  return date === null
    ? { value: null, error: "invalidDate" }
    : { value: date.toISOString() };
}

interface Choices {
  readonly fundamental: TipFundamental | null;
  readonly level: TipLevel | null;
  readonly promo: TipPromo | null;
}

/** El valor de una lista: nulo si va vacío, `undefined` si no está en ella. */
function readChoice<Value extends string>(
  typed: string,
  known: readonly Value[],
): Value | null | undefined {
  return typed === "" ? null : known.find((value) => value === typed);
}

function readChoices(values: FieldValues): Choices | null {
  const fundamental = readChoice(values.fundamental ?? "", TIP_FUNDAMENTALS);
  const level = readChoice(values.level ?? "", TIP_LEVELS);
  const promo = readChoice(values.promo ?? "", TIP_PROMOS);
  if (fundamental === undefined || level === undefined || promo === undefined) {
    return null;
  }
  return { fundamental, level, promo };
}

/** Los campos que a un tip le faltan para publicarse, cada uno con su
 * error. El video se confirma aparte. */
export function findMissing(
  { fundamental, level }: Pick<Choices, "fundamental" | "level">,
  translations: readonly Pick<TranslationRow, "locale" | "title">[],
): [string, TipFieldError][] {
  const missing: [string, TipFieldError][] = [];
  if (!translations.some(({ locale, title }) => locale === "es" && title)) {
    missing.push([tipTextField("title", "es"), "publishNeedsTitle"]);
  }
  if (fundamental === null) {
    missing.push(["fundamental", "publishNeedsFundamental"]);
  }
  if (level === null) missing.push(["level", "publishNeedsLevel"]);
  return missing;
}

function listErrors(
  checks: Readonly<Partial<Record<TipField, Checked<unknown>>>>,
): [string, TipFieldError][] {
  return Object.entries(checks).flatMap(
    ([field, check]): [string, TipFieldError][] =>
      check.error === undefined ? [] : [[field, check.error]],
  );
}

function buildSubmission(
  values: FieldValues,
  choices: Choices,
  rules: SubmissionRules,
): TipSubmission {
  const languages = rules.codes.map((code) => readLanguage(code, values));
  const translations = languages.filter(hasAnyText).map(toRow);
  const tiktokUrl = checkTiktokUrl(values.tiktokUrl ?? "");
  const slug = checkSlug(values.slug ?? "", rules);
  const publishAt = checkPublishedAt(values.publishAt ?? "", rules);
  const missing = rules.mustBeComplete
    ? findMissing(choices, translations)
    : [];
  return {
    values,
    ...choices,
    slug: slug.value,
    tiktokUrl: tiktokUrl.value,
    publishedAt: publishAt.value,
    translations,
    removedLocales: languages
      .filter((language) => !hasAnyText(language))
      .map(({ code }) => code),
    // Lo que falta para publicar manda sobre "este idioma necesita título".
    fieldErrors: Object.fromEntries([
      ...languages.flatMap(findLanguageErrors),
      ...listErrors({ tiktokUrl, slug, publishAt }),
      ...missing,
    ]),
  };
}

export function readTipSubmission(
  formData: FormData,
  rules: SubmissionRules,
): SubmissionResult {
  const names = listFieldNames(rules.codes);
  const values = readValues(formData, names);
  const choices = readChoices(values);
  // Un campo que no llega no es un campo vacío: tomarlo así borraría lo
  // guardado.
  if (Object.keys(values).length !== names.length || choices === null) {
    return { kind: "malformed", values };
  }
  return {
    kind: "read",
    submission: buildSubmission(values, choices, rules),
  };
}
