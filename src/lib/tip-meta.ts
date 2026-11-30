import type { MetaDescriptor } from "react-router";

import { DEFAULT_LANGUAGE, type Language } from "./i18n/languages";
import type { Translate } from "./i18n/translate";
import type { TipDetail } from "./tip-detail.server";
import { buildPlayerUrl } from "./tip-player";
import { TIP_FUNDAMENTAL_NAME_KEYS, TIP_LEVEL_NAME_KEYS } from "./tips";

interface TipMetaInput {
  readonly tip: TipDetail;
  readonly language: Language;
  /** La dirección canónica de la página, absoluta. */
  readonly url: string;
  readonly libraryId: string;
  readonly translate: Translate;
}

// La frase de logro, si está en el idioma de la página. Si no, una frase propia
// de ese idioma que nombra el tip.
function describeTip({ tip, language, translate }: TipMetaInput): string {
  const { achievement, title } = tip.text;
  if (achievement !== null && tip.textLanguages.achievement === language) {
    return achievement;
  }
  const fundamental = translate(TIP_FUNDAMENTAL_NAME_KEYS[tip.fundamental]);
  const level = translate(TIP_LEVEL_NAME_KEYS[tip.level]);
  return translate("tips.detail.description", {
    title,
    fundamental: fundamental.toLocaleLowerCase(language),
    level: level.toLocaleLowerCase(language),
  });
}

/** Lo que la página de un tip le dice a los buscadores y a quien la comparte
 * (NFR-008). La canónica y los `hreflang` los pinta la raíz. */
export function buildTipMeta(input: TipMetaInput): MetaDescriptor[] {
  const { tip, url, libraryId, translate } = input;
  const title = translate("tips.detail.pageTitle", { title: tip.text.title });
  const description = describeTip(input);
  return [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "video.other" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: tip.thumbnailUrl },
    { name: "twitter:card", content: "summary_large_image" },
    {
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "VideoObject",
        name: tip.text.title,
        description,
        thumbnailUrl: tip.thumbnailUrl,
        uploadDate: tip.publishedAt,
        duration: `PT${tip.durationSeconds}S`,
        embedUrl: buildPlayerUrl({ libraryId, videoId: tip.bunnyVideoId }),
        url,
        // El audio de los videos es en español (PRD de W4).
        inLanguage: DEFAULT_LANGUAGE,
      },
    },
  ];
}
