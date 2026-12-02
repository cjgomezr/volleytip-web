import type { Language } from "~/lib/i18n/languages";
import type { TipDetail, TipDetailText } from "~/lib/tip-detail.server";

// El tip que usan las pruebas de su página: publicado, con todos sus textos y
// en medio de su fundamento.

export function buildTipText(
  overrides: Partial<TipDetailText> = {},
): TipDetailText {
  return {
    title: "Recibe con los brazos firmes",
    achievement: "El balón sale alto y cerca de la red",
    keys: ["Pies quietos", "Brazos rectos", "Mira el balón"],
    commonError: "Doblar los codos al contacto",
    practice: "Diez recepciones contra la pared",
    ...overrides,
  };
}

export function buildTextLanguages(
  language: Language,
): TipDetail["textLanguages"] {
  return {
    title: language,
    achievement: language,
    keys: language,
    commonError: language,
    practice: language,
  };
}

export function buildRelatedTip(
  position: number,
  overrides: Partial<TipDetail["related"][number]> = {},
): TipDetail["related"][number] {
  return {
    id: `related-${position}`,
    slug: `tip-${position}`,
    title: `Relacionado ${position}`,
    titleLanguage: "es",
    thumbnailUrl: `https://miniaturas.prueba.volleytip.test/${position}.jpg`,
    durationSeconds: 38,
    fundamental: "reception",
    level: "basic",
    position,
    ...overrides,
  };
}

export function buildTipDetail(overrides: Partial<TipDetail> = {}): TipDetail {
  return {
    id: "5f0c8a52-2f0e-4a53-9d3c-3f6f2f6a0c11",
    slug: "recibe-firme",
    bunnyVideoId: "video-1",
    orientation: "vertical",
    durationSeconds: 52,
    thumbnailUrl: "https://miniaturas.prueba.volleytip.test/uno.jpg",
    tiktokUrl: null,
    fundamental: "reception",
    level: "basic",
    promo: "social",
    publishedAt: "2026-11-01T12:00:00+00:00",
    text: buildTipText(),
    textLanguages: buildTextLanguages("es"),
    previousSlug: "tip-2",
    nextSlug: "tip-4",
    position: 3,
    total: 8,
    related: [4, 5, 6, 7, 8].map((position) => buildRelatedTip(position)),
    ...overrides,
  };
}
