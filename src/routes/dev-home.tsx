import type { ReactElement } from "react";
import { data } from "react-router";

import { HomeContent } from "~/components/home-content";
import { serverEnv } from "~/lib/env.server";
import { getRequestLanguage, type Language } from "~/lib/i18n/languages";
import type { HomeTips } from "~/lib/load-home-tips.server";
import type { SiteStat } from "~/lib/site-stats.server";

import type { Route } from "./+types/dev-home";

// Pinta la home con tips de muestra y sin la base, para capturarla en
// Playwright. Sin tips es la home de verdad. En producción responde 404.
const NOT_FOUND_STATUS = 404;

const SAMPLE_TITLES: Readonly<Record<Language, string>> = {
  es: "Saque flotado sin efecto",
  en: "Float serve with no spin",
};

const SAMPLE_STAT_LABELS: Readonly<Record<Language, readonly string[]>> = {
  es: ["seguidores en Instagram", "seguidores en TikTok"],
  en: ["Instagram followers", "TikTok followers"],
};

function buildSampleStats(language: Language): readonly SiteStat[] {
  const samples = [
    { id: "instagram", value: "116K" },
    { id: "tiktok", value: "530K" },
  ] as const;
  return samples.map(({ id, value }, index) => ({
    id,
    value,
    valueLanguage: language,
    label: SAMPLE_STAT_LABELS[language][index] ?? "",
    labelLanguage: language,
  }));
}

function buildSampleTips(language: Language): HomeTips {
  return {
    latest: {
      id: "dev-latest",
      slug: "muestra-1",
      title: SAMPLE_TITLES[language],
      titleLanguage: language,
      thumbnailUrl: "/brand/mark.png",
      durationSeconds: 52,
      fundamental: "serve",
      level: "intermediate",
    },
    counts: {
      serve: 24,
      reception: 31,
      setting: 1,
      attack: 18,
      block: 0,
      defense: 12,
    },
  };
}

export function loader({ request }: Route.LoaderArgs): {
  readonly language: Language;
  readonly stats: readonly SiteStat[];
  readonly cdnHost: string;
  readonly tips: HomeTips;
} {
  if (serverEnv.appEnv === "production") {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  const language = getRequestLanguage(request);
  return {
    language,
    stats: buildSampleStats(language),
    cdnHost: serverEnv.imageCdnHost,
    tips: buildSampleTips(language),
  };
}

export default function DevHome({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <HomeContent {...loaderData} />;
}

export function meta(): Route.MetaDescriptors {
  return [
    { title: "Home · VolleyTip (muestra)" },
    { name: "robots", content: "noindex" },
  ];
}
