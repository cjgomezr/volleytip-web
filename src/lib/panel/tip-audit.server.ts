import { isDeepStrictEqual } from "node:util";

import { z } from "zod";

import type { Json } from "../database.types";

// Lo que la bitácora guarda de un tip. Los textos largos no se copian: se
// anota cuáles cambiaron.

const textSchema = z.object({
  title: z.string(),
  achievement: z.string().nullable(),
  keys: z.array(z.string()),
  common_error: z.string().nullable(),
  practice: z.string().nullable(),
});

const snapshotSchema = z.object({
  slug: z.string(),
  state: z.string(),
  published_at: z.string().nullable(),
  fundamental: z.string().nullable(),
  level: z.string().nullable(),
  tiktok_url: z.string().nullable(),
  promo: z.object({ type: z.string() }).nullable(),
  translations: z.record(z.string(), textSchema),
});

const savedSchema = z.object({
  before: snapshotSchema,
  after: snapshotSchema,
});

export type SavedTip = z.infer<typeof savedSchema>;
type Snapshot = SavedTip["before"];

const LONG_TEXTS = ["achievement", "keys", "common_error", "practice"] as const;

export const AUDITED_TIP_FIELDS = [
  "state",
  "published_at",
  "slug",
  "fundamental",
  "level",
  "tiktok_url",
  "promo",
  "titles",
  "edited_texts",
] as const;

export type AuditedTipField = (typeof AUDITED_TIP_FIELDS)[number];

/** Lo que devuelve `save_tip`, o `null` si no tiene esa forma. */
export function parseSavedTip(value: Json): SavedTip | null {
  const parsed = savedSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function listEditedTexts({ before, after }: SavedTip): string[] {
  const locales = Object.keys({
    ...before.translations,
    ...after.translations,
  }).sort();
  return locales.flatMap((locale) =>
    LONG_TEXTS.filter((part) => {
      const previous = before.translations[locale]?.[part] ?? null;
      const next = after.translations[locale]?.[part] ?? null;
      // Un idioma nuevo sin claves no las "editó".
      return !isDeepStrictEqual(
        previous ?? (part === "keys" ? [] : null),
        next ?? (part === "keys" ? [] : null),
      );
    }).map((part) => `${locale}.${part}`),
  );
}

function toAudited(
  { translations, ...fields }: Snapshot,
  editedTexts: string[],
): Readonly<Record<AuditedTipField, Json>> {
  return {
    ...fields,
    titles: Object.fromEntries(
      Object.entries(translations).map(([locale, { title }]) => [
        locale,
        title,
      ]),
    ),
    edited_texts: editedTexts,
  };
}

export function buildTipAuditSnapshots(saved: SavedTip): {
  readonly before: Readonly<Record<AuditedTipField, Json>>;
  readonly after: Readonly<Record<AuditedTipField, Json>>;
} {
  return {
    before: toAudited(saved.before, []),
    after: toAudited(saved.after, listEditedTexts(saved)),
  };
}
