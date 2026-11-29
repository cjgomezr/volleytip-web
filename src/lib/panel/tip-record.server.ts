import { isUuid } from "../is-uuid";
import type { Database } from "../database.types";
import type { TypedSupabaseClient } from "../supabase/typed-client";

// Un tip tal como está guardado, leído con la sesión de un admin.

type TipRow = Database["public"]["Tables"]["tips"]["Row"];
type TranslationRow = Database["public"]["Tables"]["tip_translations"]["Row"];

const COLUMNS =
  "id, slug, status, published_at, first_published_at, fundamental, level, tiktok_url, promo, is_featured, bunny_video_id, orientation, duration_seconds, thumbnail_url, tip_translations(locale, title, achievement, keys, common_error, practice)";

export type TipRecord = Pick<
  TipRow,
  | "id"
  | "slug"
  | "status"
  | "published_at"
  | "first_published_at"
  | "fundamental"
  | "level"
  | "tiktok_url"
  | "promo"
  | "is_featured"
  | "bunny_video_id"
  | "orientation"
  | "duration_seconds"
  | "thumbnail_url"
> & {
  readonly tip_translations: readonly Pick<
    TranslationRow,
    "locale" | "title" | "achievement" | "keys" | "common_error" | "practice"
  >[];
};

/** Un tip por su id, o `null` si no existe. */
export async function readTipRecord(
  client: TypedSupabaseClient,
  tipId: string,
): Promise<TipRecord | null> {
  if (!isUuid(tipId)) return null;
  const { data, error } = await client
    .from("tips")
    .select(COLUMNS)
    .eq("id", tipId);
  if (error !== null) {
    throw new Error(`No se pudo leer el tip ${tipId}: ${error.message}`, {
      cause: error,
    });
  }
  return data[0] ?? null;
}

function isPast(instant: string | null): boolean {
  return instant !== null && Date.parse(instant) <= Date.now();
}

/** Un tip que ya salió alguna vez conserva su dirección. */
export function isSlugLocked(
  tip: Pick<TipRecord, "first_published_at">,
): boolean {
  return isPast(tip.first_published_at);
}
