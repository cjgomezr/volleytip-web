import type { ReactElement } from "react";
import { Link } from "react-router";

import { langFor } from "~/lib/i18n/lang-for";
import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import type { RelatedTipData, TipDetail } from "~/lib/tip-detail.server";
import { TIP_FUNDAMENTAL_NAME_KEYS } from "~/lib/tips";
import { getTipPath, getTipsListPath } from "~/lib/tips-path";

import { TRANSITION_STYLES } from "../pressable-styles";

import { THUMBNAIL_TAG_STYLES, TipThumbnail } from "./tip-thumbnail";

const NUMBER_DIGITS = 2;

function RelatedTipCard({
  tip,
  language,
}: {
  readonly tip: RelatedTipData;
  readonly language: Language;
}): ReactElement {
  return (
    <Link
      to={getTipPath(language, tip.slug)}
      className="group block rounded-card text-brand-mist no-underline"
    >
      <div className="relative aspect-[9/16] overflow-hidden rounded-card bg-brand-night">
        <TipThumbnail
          url={tip.thumbnailUrl}
          durationSeconds={tip.durationSeconds}
        />
        {/* El número en el recorrido. Es un adorno: la lista ya va en orden. */}
        <span
          aria-hidden="true"
          className={`${THUMBNAIL_TAG_STYLES} absolute top-2.5 left-2.5 font-display text-[28px] leading-none font-normal text-brand-red`}
        >
          {String(tip.position).padStart(NUMBER_DIGITS, "0")}
        </span>
      </div>
      <h3
        lang={langFor(tip.titleLanguage, language)}
        className={`mt-2.5 mb-0 text-[16px] leading-[1.3] font-bold break-words group-hover:text-brand-lime group-active:text-brand-lime ${TRANSITION_STYLES}`}
      >
        {tip.title}
      </h3>
    </Link>
  );
}

/** "Sigue con [fundamento]". Sin compañeros no pinta nada. */
export function TipRelated({
  tip,
  language,
}: {
  readonly tip: TipDetail;
  readonly language: Language;
}): ReactElement | null {
  const translate = useTranslate();
  if (tip.related.length === 0) return null;
  const fundamental = translate(
    TIP_FUNDAMENTAL_NAME_KEYS[tip.fundamental],
  ).toLocaleLowerCase(language);
  const filtered = { fundamental: tip.fundamental, query: "", page: 1 };
  return (
    <div className="bg-brand-indigo">
      <section className="mx-auto max-w-[1280px] px-4 py-12 md:px-6 md:py-16">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <h2 className="m-0 font-display text-[40px] leading-none font-normal uppercase md:text-[48px]">
            {translate("tips.related.heading", { fundamental })}
          </h2>
          <Link
            to={getTipsListPath(language, filtered)}
            className={`inline-flex min-h-11 items-center gap-1.5 font-bold underline hover:text-brand-lime active:text-brand-lime ${TRANSITION_STYLES}`}
          >
            {translate("tips.related.all", { count: tip.total, fundamental })}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
        <ul
          aria-label={translate("tips.related.carousel")}
          className="-mx-4 flex list-none snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-2 md:mx-0 md:grid md:grid-cols-5 md:snap-none md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-6"
        >
          {tip.related.map((related) => (
            <li
              key={related.id}
              className="w-[42%] shrink-0 snap-start md:w-auto md:min-w-0"
            >
              <RelatedTipCard tip={related} language={language} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
