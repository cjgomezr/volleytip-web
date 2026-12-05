import type { ReactElement } from "react";
import { Link } from "react-router";

import { LocalizedLink } from "~/components/localized-link";
import { TRANSITION_STYLES } from "~/components/pressable-styles";
import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { TIP_FUNDAMENTAL_NAME_KEYS, TIP_FUNDAMENTALS } from "~/lib/tips";
import { getTipsListPath } from "~/lib/tips-path";
import type { TipCounts } from "~/lib/tips.server";

const NUMBER_DIGITS = 2;

const CARD_STYLES = `flex h-full min-h-[132px] flex-col justify-between gap-4 rounded-card bg-brand-indigo p-4 text-brand-mist no-underline hovered:inset-ring-2 hovered:inset-ring-brand-lime pressed:bg-brand-mist pressed:text-brand-night lg:min-h-[212px] ${TRANSITION_STYLES}`;

const ALL_STYLES = `inline-flex min-h-11 items-center text-[15px] font-bold text-brand-mist underline hovered:text-brand-lime pressed:text-brand-lime ${TRANSITION_STYLES}`;

/**
 * Los seis fundamentos con sus publicados, cada uno enlazado al listado
 * filtrado. En celular van en una fila que se desliza.
 */
export function HomeFundamentals({
  language,
  counts,
}: {
  readonly language: Language;
  readonly counts: TipCounts;
}): ReactElement {
  const translate = useTranslate();
  return (
    <section className="mx-auto max-w-[1280px] px-6 pt-12 md:pt-20">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 className="m-0 font-display text-[40px] leading-none font-normal uppercase md:text-[56px]">
          {translate("home.fundamentals.title")}
        </h2>
        <LocalizedLink page="tips" className={ALL_STYLES}>
          {translate("home.fundamentals.all")}
        </LocalizedLink>
      </div>
      {/* El relleno deja sitio al anillo de foco dentro de la fila. */}
      <ul className="-mx-6 mt-4 mb-0 flex list-none scroll-px-6 gap-3 overflow-x-auto px-6 py-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 lg:grid-cols-6">
        {TIP_FUNDAMENTALS.map((fundamental, index) => (
          <li key={fundamental} className="w-[156px] shrink-0 md:w-auto">
            <Link
              to={getTipsListPath(language, {
                fundamental,
                query: "",
                page: 1,
              })}
              className={CARD_STYLES}
            >
              <span
                aria-hidden="true"
                className="font-display text-[32px] leading-none text-brand-red lg:text-[48px]"
              >
                {String(index + 1).padStart(NUMBER_DIGITS, "0")}
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-display text-[24px] leading-tight uppercase xl:text-[30px]">
                  {translate(TIP_FUNDAMENTAL_NAME_KEYS[fundamental])}
                </span>
                <span className="text-[13px] font-semibold">
                  {translate("home.fundamentals.count", {
                    count: counts[fundamental],
                  })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
