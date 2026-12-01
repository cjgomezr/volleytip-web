/** Lo que pinta `/dev/correos`: cada plantilla registrada, en cada idioma. */

import { SUPPORTED_LANGUAGES, type Language } from "../i18n/languages";
import { EMAIL_BAND_VARIANTS, type EmailBandVariant } from "./email-content";
import { BAND_PARAMS } from "./sample-bands";
import {
  EMAIL_TEMPLATE_NAMES,
  renderSampleEmail,
  type EmailTemplateName,
} from "./templates.server";

const PREVIEW_PATH = "/dev/correos/vista";

export type ParsedBand =
  | { readonly ok: true; readonly band: EmailBandVariant | undefined }
  | { readonly ok: false };

/** Sin parámetro, cada plantilla sale con su propia franja. */
export function parseBandParam(param: string | null): ParsedBand {
  if (param === null) return { ok: true, band: undefined };
  const band = EMAIL_BAND_VARIANTS.find(
    (variant) => BAND_PARAMS[variant] === param,
  );
  return band === undefined ? { ok: false } : { ok: true, band };
}

export interface EmailSample {
  readonly language: Language;
  readonly subject: string;
  readonly text: string;
  /** El HTML solo, para pintarlo en un marco sin los estilos del sitio. */
  readonly previewPath: string;
}

export interface TemplateSamples {
  readonly template: EmailTemplateName;
  readonly samples: readonly EmailSample[];
}

export interface SampleListRequest {
  readonly siteOrigin: string;
  readonly band: EmailBandVariant | undefined;
}

function buildSample(
  template: EmailTemplateName,
  language: Language,
  { siteOrigin, band }: SampleListRequest,
): EmailSample {
  const { subject, text } = renderSampleEmail(template, {
    language,
    siteOrigin,
    band,
  });
  const query = new URLSearchParams({
    plantilla: template,
    idioma: language,
    ...(band === undefined ? {} : { franja: BAND_PARAMS[band] }),
  });
  return {
    language,
    subject,
    text,
    previewPath: `${PREVIEW_PATH}?${query.toString()}`,
  };
}

export function buildSampleList(
  request: SampleListRequest,
): readonly TemplateSamples[] {
  return EMAIL_TEMPLATE_NAMES.map((template) => ({
    template,
    samples: SUPPORTED_LANGUAGES.map(({ code }) =>
      buildSample(template, code, request),
    ),
  }));
}
