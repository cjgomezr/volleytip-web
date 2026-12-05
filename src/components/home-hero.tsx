import type { ReactElement } from "react";

import { HomeLatestTip } from "~/components/home-latest-tip";
import { LocalizedLink } from "~/components/localized-link";
import { TRANSITION_STYLES } from "~/components/pressable-styles";
import { SocialNetworkLinks } from "~/components/social-network-links";
import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { TIKTOK_URL } from "~/lib/social-links";
import type { TipCardData } from "~/lib/tips-listing.server";

const CTA_STYLES = `inline-flex min-h-[54px] items-center justify-center rounded-pill bg-brand-red px-7 py-2 text-[17px] leading-tight font-bold text-brand-night no-underline hovered:bg-brand-lime pressed:bg-brand-mist ${TRANSITION_STYLES}`;

// Con tips publicados lleva al listado; sin ellos, a TikTok en otra pestaña.
function HeroCta({ hasTips }: { readonly hasTips: boolean }): ReactElement {
  const translate = useTranslate();
  if (hasTips) {
    return (
      <LocalizedLink page="tips" className={CTA_STYLES}>
        {translate("home.hero.cta")}
      </LocalizedLink>
    );
  }
  return (
    <a
      href={TIKTOK_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={CTA_STYLES}
    >
      {translate("home.hero.cta")}
      <span className="sr-only"> {translate("home.hero.opensInNewTab")}</span>
    </a>
  );
}

interface HomeHeroProps {
  readonly language: Language;
  /** Nulo cuando no hay tips publicados. */
  readonly latestTip: TipCardData | null;
}

/** El héroe de la home, con el último video al lado en computador y debajo en
 * pantallas angostas. */
export function HomeHero({ language, latestTip }: HomeHeroProps): ReactElement {
  const translate = useTranslate();
  const columns =
    latestTip === null
      ? ""
      : "lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center lg:gap-12";

  return (
    <section
      className={`mx-auto max-w-[1280px] px-6 pt-10 pb-12 md:pt-16 md:pb-20 ${columns}`}
    >
      <div className="min-w-0">
        <p className="m-0 text-[12px] font-bold tracking-[0.12em] uppercase">
          {translate("home.eyebrow")}
        </p>
        <h1 className="mt-4 mb-0 font-display text-[56px] leading-[0.95] font-normal uppercase md:text-[96px]">
          {translate("home.headingStart")}{" "}
          <span className="text-brand-red">
            {translate("home.headingHighlight")}
          </span>{" "}
          {translate("home.headingEnd")}
        </h1>
        <p className="mt-6 mb-0 max-w-[44ch] text-[16px] leading-[1.5] text-ink-muted">
          {translate("home.intro")}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <HeroCta hasTips={latestTip !== null} />
          <SocialNetworkLinks />
        </div>
      </div>
      {latestTip === null ? null : (
        <HomeLatestTip tip={latestTip} language={language} />
      )}
    </section>
  );
}
