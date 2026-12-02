import type { ReactElement } from "react";
import { data } from "react-router";

import { serverEnv } from "~/lib/env.server";
import { getRequestLanguage, type Language } from "~/lib/i18n/languages";
import type { TipDetail, TipDetailText } from "~/lib/tip-detail.server";

import type { Route } from "./+types/dev-tip";
import { TipPage } from "./tip-page";

// Pinta la página de un tip sin tocar la base, para capturarla en Playwright:
// un tip vertical por omisión y con `?estado=` horizontal, sin-textos,
// primero o ultimo. En producción responde 404.
const NOT_FOUND_STATUS = 404;
const STATE_PARAM = "estado";
const SAMPLE_TOTAL = 8;
const SAMPLE_POSITION = 3;
const RELATED_LIMIT = 5;
const SAMPLE_THUMBNAIL = "/brand/mark.png";

const SAMPLE_TEXTS: Readonly<Record<Language, TipDetailText>> = {
  es: {
    title: "Recibe con los brazos firmes",
    achievement: "Aprende a dejar el balón alto y cerca de la red.",
    keys: [
      "Pies quietos antes del contacto",
      "Brazos rectos y juntos",
      "Mira el balón hasta el final",
    ],
    commonError: "Doblar los codos justo al tocar el balón.",
    practice: "Diez recepciones seguidas contra la pared.",
  },
  en: {
    title: "Receive with a firm platform",
    achievement: "Learn to leave the ball high and close to the net.",
    keys: [
      "Still feet before contact",
      "Straight arms, held together",
      "Watch the ball all the way",
    ],
    commonError: "Bending your elbows right as you touch the ball.",
    practice: "Ten passes in a row against the wall.",
  },
};

function buildRelated(
  position: number,
  language: Language,
): TipDetail["related"][number] {
  // El último cae al español, como un tip sin textos en inglés.
  const titleLanguage = position === SAMPLE_TOTAL ? "es" : language;
  return {
    id: `dev-${position}`,
    slug: `muestra-${position}`,
    title: SAMPLE_TEXTS[titleLanguage].title,
    titleLanguage,
    thumbnailUrl: SAMPLE_THUMBNAIL,
    durationSeconds: 38,
    fundamental: "reception",
    level: "basic",
    position,
  };
}

// El recorrido de una posición: sus vecinos y los que muestra "Sigue con".
function buildJourney(
  position: number,
  language: Language,
): Pick<
  TipDetail,
  "position" | "total" | "previousSlug" | "nextSlug" | "related"
> {
  const isLast = position === SAMPLE_TOTAL;
  const firstRelated = isLast ? 1 : position + 1;
  const count = Math.min(
    RELATED_LIMIT,
    isLast ? RELATED_LIMIT : SAMPLE_TOTAL - position,
  );
  return {
    position,
    total: SAMPLE_TOTAL,
    previousSlug: position === 1 ? null : `muestra-${position - 1}`,
    nextSlug: isLast ? null : `muestra-${position + 1}`,
    related: Array.from({ length: count }, (_, index) =>
      buildRelated(firstRelated + index, language),
    ),
  };
}

function buildSampleTip(language: Language): TipDetail {
  return {
    id: "dev-tip",
    slug: "muestra",
    bunnyVideoId: "video-de-muestra",
    orientation: "vertical",
    durationSeconds: 52,
    thumbnailUrl: SAMPLE_THUMBNAIL,
    tiktokUrl: "https://www.tiktok.com/@volleytip/video/1",
    fundamental: "reception",
    level: "basic",
    promo: "social",
    publishedAt: "2026-11-01T12:00:00+00:00",
    text: SAMPLE_TEXTS[language],
    textLanguages: {
      title: language,
      achievement: language,
      keys: language,
      commonError: language,
      practice: language,
    },
    ...buildJourney(SAMPLE_POSITION, language),
  };
}

function buildStateTip(
  state: string,
  language: Language,
): TipDetail | undefined {
  const sample = buildSampleTip(language);
  switch (state) {
    case "vertical":
      return sample;
    case "horizontal":
      return { ...sample, orientation: "horizontal", promo: "app" };
    case "sin-textos":
      return {
        ...sample,
        text: {
          ...sample.text,
          achievement: null,
          keys: [],
          commonError: null,
          practice: null,
        },
      };
    case "primero":
      return { ...sample, ...buildJourney(1, language) };
    case "ultimo":
      return { ...sample, ...buildJourney(SAMPLE_TOTAL, language) };
    default:
      return undefined;
  }
}

export function loader({ request }: Route.LoaderArgs): {
  readonly tip: TipDetail;
  readonly language: Language;
  readonly libraryId: string;
  readonly shareUrl: string;
} {
  const language = getRequestLanguage(request);
  const state =
    new URL(request.url).searchParams.get(STATE_PARAM) ?? "vertical";
  const tip = buildStateTip(state, language);
  if (serverEnv.appEnv === "production" || tip === undefined) {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  return {
    tip,
    language,
    libraryId: serverEnv.bunnyStreamLibraryId,
    shareUrl: new URL(request.url).href,
  };
}

export default function DevTip({
  loaderData,
}: Route.ComponentProps): ReactElement {
  return <TipPage {...loaderData} />;
}

export function meta(): Route.MetaDescriptors {
  return [
    { title: "Tip · VolleyTip (muestra)" },
    { name: "robots", content: "noindex" },
  ];
}
