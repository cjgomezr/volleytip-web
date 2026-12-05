import type { Language } from "./i18n/languages";
import { giveUpAfter } from "./site-settings.server";
import { toTipCard, type TipCardData } from "./tips-listing.server";
import { readTipsOverview, type TipCounts } from "./tips.server";

/** Lo máximo que la home espera a la base por los tips. */
export const HOME_TIPS_TIMEOUT_MS = 1500;

export interface HomeTips {
  readonly latest: TipCardData;
  readonly counts: TipCounts;
}

/**
 * Los tips de la home, o nulo si no hay ninguno publicado. Si la base falla o
 * tarda, también nulo: la home sale como antes de tener tips en vez de caerse.
 */
export async function loadHomeTips(
  language: Language,
): Promise<HomeTips | null> {
  try {
    const { latest, counts } = await giveUpAfter(
      HOME_TIPS_TIMEOUT_MS,
      readTipsOverview(language),
    );
    return latest === null ? null : { latest: toTipCard(latest), counts };
  } catch (error) {
    console.error("No se pudieron leer los tips de la home", error);
    return null;
  }
}
