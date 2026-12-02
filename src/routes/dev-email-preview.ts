import { data } from "react-router";

import { parseBandParam } from "~/lib/email/sample-emails.server";
import {
  isEmailTemplateName,
  renderSampleEmail,
} from "~/lib/email/templates.server";
import { serverEnv } from "~/lib/env.server";
import { isSupportedLanguage } from "~/lib/i18n/languages";

import type { Route } from "./+types/dev-email-preview";

// El HTML de un correo de muestra, tal como saldría, sin nada del sitio
// alrededor: `?plantilla=sample&idioma=es&franja=rojo`. Lo enmarca
// /dev/correos. En producción responde 404.
const NOT_FOUND_STATUS = 404;

function notFound(): never {
  throw data(null, { status: NOT_FOUND_STATUS });
}

export function loader({ request }: Route.LoaderArgs): Response {
  if (serverEnv.appEnv === "production") notFound();
  const params = new URL(request.url).searchParams;
  const template = params.get("plantilla") ?? "";
  const language = params.get("idioma") ?? "";
  const parsed = parseBandParam(params.get("franja"));
  if (
    !isEmailTemplateName(template) ||
    !isSupportedLanguage(language) ||
    !parsed.ok
  ) {
    notFound();
  }
  const { html } = renderSampleEmail(template, {
    language,
    siteOrigin: serverEnv.siteOrigin,
    band: parsed.band,
  });
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex",
    },
  });
}
