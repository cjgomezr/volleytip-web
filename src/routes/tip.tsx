import type { ReactElement } from "react";
import { data, type MetaDescriptor } from "react-router";

import { serverEnv } from "~/lib/env.server";
import { buildPageAddresses } from "~/lib/i18n/language-alternates";
import { getRequestLanguage, type Language } from "~/lib/i18n/languages";
import { getTranslate } from "~/lib/i18n/messages.server";
import { loadTipDetail, type TipDetail } from "~/lib/tip-detail.server";
import { buildTipMeta } from "~/lib/tip-meta";

import type { Route } from "./+types/tip";
import { TipPage } from "./tip-page";

const NOT_FOUND_STATUS = 404;

export interface TipData {
  readonly tip: TipDetail;
  readonly language: Language;
  /** La librería de Bunny Stream. No es secreta: va en la dirección del
   * reproductor. La llave de API nunca sale del servidor. */
  readonly libraryId: string;
  /** La dirección canónica del tip en el idioma de la página. */
  readonly shareUrl: string;
  readonly meta: MetaDescriptor[];
}

export async function loader({
  request,
  params,
}: Route.LoaderArgs): Promise<TipData> {
  const language = getRequestLanguage(request);
  const tip = await loadTipDetail(language, params.slug);
  if (tip === null) {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  const libraryId = serverEnv.bunnyStreamLibraryId;
  const { canonical } = buildPageAddresses({
    siteOrigin: serverEnv.siteOrigin,
    language,
    page: "tip",
    params: { slug: tip.slug },
  });
  const meta = buildTipMeta({
    tip,
    language,
    url: canonical,
    libraryId,
    translate: getTranslate(language),
  });
  return { tip, language, libraryId, shareUrl: canonical, meta };
}

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  // En el 404 no hay datos: el título lo pone la página de error.
  return loaderData?.meta ?? [];
}

export default function Tip({
  loaderData,
}: Route.ComponentProps): ReactElement {
  const { tip, language, libraryId, shareUrl } = loaderData;
  return (
    <TipPage
      tip={tip}
      language={language}
      libraryId={libraryId}
      shareUrl={shareUrl}
    />
  );
}
