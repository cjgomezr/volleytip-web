import type { ReactElement, ReactNode } from "react";

import { formatDuration } from "~/lib/i18n/format";
import { langFor } from "~/lib/i18n/lang-for";
import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import type { TipDetail } from "~/lib/tip-detail.server";
import {
  TIP_FUNDAMENTAL_NAME_KEYS,
  TIP_LEVEL_NAME_KEYS,
  type TipOrientation,
} from "~/lib/tips";

const CHIP_STYLES = "rounded-pill border px-3 py-1.5";

// Con el video horizontal los textos van en una columna angosta.
const TITLE_SIZE_STYLES: Readonly<Record<TipOrientation, string>> = {
  vertical: "lg:text-[80px]",
  horizontal: "lg:text-[56px]",
};

interface TipPartProps {
  readonly tip: TipDetail;
  readonly language: Language;
}

function TipChips({ tip }: { readonly tip: TipDetail }): ReactElement {
  const translate = useTranslate();
  const duration = formatDuration(tip.durationSeconds);
  return (
    <p className="m-0 flex flex-wrap items-center gap-2.5 text-[14px] font-semibold">
      <span
        className={`${CHIP_STYLES} border-brand-lime bg-brand-lime text-brand-night`}
      >
        {translate(TIP_FUNDAMENTAL_NAME_KEYS[tip.fundamental])}
      </span>
      <span className={`${CHIP_STYLES} border-ink-muted`}>
        {translate(TIP_LEVEL_NAME_KEYS[tip.level])}
      </span>
      <span className="text-ink-muted">
        <span aria-hidden="true">{duration}</span>
        <span className="sr-only">
          {translate("tips.card.duration", { duration })}
        </span>
      </span>
    </p>
  );
}

function TipKeys({ tip, language }: TipPartProps): ReactElement {
  const translate = useTranslate();
  const { keys } = tip.text;
  const lang = langFor(tip.textLanguages.keys, language);
  return (
    <>
      <h2 className="mt-8 mb-4 text-[12px] font-bold tracking-[0.12em] uppercase md:mt-10">
        {translate("tips.keys.heading", { count: keys.length })}
      </h2>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {keys.map((key, position) => (
          // Las claves no tienen id y pueden repetirse: manda su lugar.
          <li
            key={`${position}-${key}`}
            className="flex items-center gap-4 rounded-card bg-brand-indigo p-4 md:items-baseline md:bg-transparent md:p-0"
          >
            <span
              aria-hidden="true"
              className="w-7 shrink-0 font-display text-[36px] leading-none text-brand-red md:text-[40px]"
            >
              {position + 1}
            </span>
            <span
              lang={lang}
              className="min-w-0 text-[16px] leading-[1.5] break-words md:text-[18px]"
            >
              {key}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Los chips, el título, la frase de logro, las acciones y las claves. Lo
 * que el tip no tiene no se pinta. */
export function TipInfo({
  tip,
  language,
  actions,
}: TipPartProps & { readonly actions: ReactNode }): ReactElement {
  const { title, achievement, keys } = tip.text;
  return (
    <div className="min-w-0">
      <TipChips tip={tip} />
      <h1
        lang={langFor(tip.textLanguages.title, language)}
        className={`mt-5 mb-0 font-display text-[44px] leading-[0.95] font-normal break-words uppercase md:text-[56px] ${TITLE_SIZE_STYLES[tip.orientation]}`}
      >
        {title}
      </h1>
      {achievement === null ? null : (
        <p
          lang={langFor(tip.textLanguages.achievement, language)}
          className="mt-4 mb-0 max-w-[560px] text-[18px] leading-[1.5] break-words text-ink-muted md:text-[20px]"
        >
          {achievement}
        </p>
      )}
      {actions}
      {keys.length === 0 ? null : <TipKeys tip={tip} language={language} />}
    </div>
  );
}
