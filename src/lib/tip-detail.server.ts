import type { Language } from "./i18n/languages";
import type { TipPromo } from "./tips";
import { toTipCard, type TipCardData } from "./tips-listing.server";
import {
  readTipBySlug,
  readTipNeighbours,
  type Tip,
  type TipNeighbours,
  type TipReadingOptions,
  type TipText,
} from "./tips.server";

// Lo que la página de un tip le entrega al navegador, campo por campo.

export const RELATED_TIPS_LIMIT = 5;
// Sin promoción configurada, las redes (FR-014).
const DEFAULT_PROMO: TipPromo = "social";

export type TipDetailText = TipText;

export interface RelatedTipData extends TipCardData {
  /** Su número en el recorrido del fundamento, desde 1. */
  readonly position: number;
}

type ShownTipFields =
  | "id"
  | "slug"
  | "bunnyVideoId"
  | "orientation"
  | "durationSeconds"
  | "thumbnailUrl"
  | "tiktokUrl"
  | "fundamental"
  | "level"
  | "publishedAt"
  | "text"
  | "textLanguages";

export interface TipDetail extends Pick<Tip, ShownTipFields> {
  readonly promo: TipPromo;
  readonly previousSlug: string | null;
  readonly nextSlug: string | null;
  /** "Tip {position} de {total}", entre los de su fundamento. */
  readonly position: number;
  readonly total: number;
  /** "Sigue con": vacío si no tiene compañeros de fundamento. */
  readonly related: readonly RelatedTipData[];
}

// Los que siguen. El último no tiene: muestra los primeros, para que quien
// llega a él tenga con qué seguir.
function toRelated({
  position,
  following,
  leading,
}: TipNeighbours): RelatedTipData[] {
  const hasFollowing = following.length > 0;
  const firstPosition = hasFollowing ? position + 1 : 1;
  return (hasFollowing ? following : leading).map((tip, index) => ({
    ...toTipCard(tip),
    position: firstPosition + index,
  }));
}

function toDetail(tip: Tip, neighbours: TipNeighbours): TipDetail {
  return {
    id: tip.id,
    slug: tip.slug,
    bunnyVideoId: tip.bunnyVideoId,
    orientation: tip.orientation,
    durationSeconds: tip.durationSeconds,
    thumbnailUrl: tip.thumbnailUrl,
    tiktokUrl: tip.tiktokUrl,
    fundamental: tip.fundamental,
    level: tip.level,
    publishedAt: tip.publishedAt,
    text: tip.text,
    textLanguages: tip.textLanguages,
    promo: tip.promo ?? DEFAULT_PROMO,
    previousSlug: neighbours.previous?.slug ?? null,
    nextSlug: neighbours.following[0]?.slug ?? null,
    position: neighbours.position,
    total: neighbours.total,
    related: toRelated(neighbours),
  };
}

/** Un tip publicado con su recorrido, o nulo si en esa dirección no hay uno
 * público. Si la base falla, lanza. */
export async function loadTipDetail(
  language: Language,
  slug: string,
  options: TipReadingOptions = {},
): Promise<TipDetail | null> {
  const tip = await readTipBySlug(language, slug, options);
  if (tip === null) return null;
  const neighbours = await readTipNeighbours(language, tip, {
    ...options,
    limit: RELATED_TIPS_LIMIT,
  });
  return toDetail(tip, neighbours);
}
