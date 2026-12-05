import type { ReactElement } from "react";

import type { Language } from "~/lib/i18n/languages";
import type { HomeTips } from "~/lib/load-home-tips.server";
import type { SiteStat } from "~/lib/site-stats.server";

import { HomeAbout } from "./home-about";
import { HomeFundamentals } from "./home-fundamentals";
import { HomeHero } from "./home-hero";
import { StatsStrip } from "./stats-strip";

interface HomeContentProps {
  readonly language: Language;
  readonly stats: readonly SiteStat[];
  readonly cdnHost: string;
  readonly tips: HomeTips | null;
}

/** Los bloques de la home que no envían nada. La muestra de `/dev/home` pinta
 * los mismos. */
export function HomeContent({
  language,
  stats,
  cdnHost,
  tips,
}: HomeContentProps): ReactElement {
  return (
    <>
      <HomeHero language={language} latestTip={tips?.latest ?? null} />
      <StatsStrip stats={stats} pageLanguage={language} />
      {tips === null ? null : (
        <HomeFundamentals language={language} counts={tips.counts} />
      )}
      <HomeAbout cdnHost={cdnHost} />
    </>
  );
}
