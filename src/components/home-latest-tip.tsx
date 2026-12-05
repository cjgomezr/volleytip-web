import type { ReactElement } from "react";
import { Link } from "react-router";

import { TRANSITION_STYLES } from "~/components/pressable-styles";
import { TipThumbnail } from "~/components/tips/tip-thumbnail";
import { langFor } from "~/lib/i18n/lang-for";
import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { TIP_FUNDAMENTAL_NAME_KEYS, TIP_LEVEL_NAME_KEYS } from "~/lib/tips";
import type { TipCardData } from "~/lib/tips-listing.server";
import { getTipPath } from "~/lib/tips-path";

const CHIP_STYLES = "rounded-pill border border-ink-muted px-3 py-1";

/** La tarjeta del último video dentro del héroe. La miniatura es perezosa: no
 * es el LCP de la home. */
export function HomeLatestTip({
  tip,
  language,
}: {
  readonly tip: TipCardData;
  readonly language: Language;
}): ReactElement {
  const translate = useTranslate();
  return (
    <Link
      to={getTipPath(language, tip.slug)}
      className="group mt-10 block w-full max-w-[420px] overflow-hidden rounded-panel bg-brand-indigo text-brand-mist no-underline lg:mt-0"
    >
      <div className="relative aspect-[4/5] bg-brand-night lg:aspect-[2/3]">
        <TipThumbnail
          url={tip.thumbnailUrl}
          durationSeconds={tip.durationSeconds}
        />
        <span className="absolute top-3 left-3 rounded-tag bg-brand-red px-2.5 py-1.5 text-[12px] font-bold tracking-[0.08em] text-brand-night uppercase">
          {translate("tips.latest.badge")}
        </span>
      </div>
      <div className="p-5">
        <h2
          lang={langFor(tip.titleLanguage, language)}
          className={`m-0 line-clamp-2 text-[18px] leading-[1.3] font-bold break-words group-hover:text-brand-lime group-active:text-brand-lime ${TRANSITION_STYLES}`}
        >
          {tip.title}
        </h2>
        <p className="mt-3 mb-0 flex flex-wrap gap-2 text-[13px] font-semibold">
          <span className={CHIP_STYLES}>
            {translate(TIP_FUNDAMENTAL_NAME_KEYS[tip.fundamental])}
          </span>
          <span className={CHIP_STYLES}>
            {translate(TIP_LEVEL_NAME_KEYS[tip.level])}
          </span>
        </p>
      </div>
    </Link>
  );
}
