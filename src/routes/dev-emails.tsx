import { useEffect, useRef, useState, type ReactElement } from "react";
import { data, Link } from "react-router";

import {
  EMAIL_BAND_VARIANTS,
  type EmailBandVariant,
} from "~/lib/email/email-content";
import { BAND_PARAMS } from "~/lib/email/sample-bands";
import {
  buildSampleList,
  parseBandParam,
  type EmailSample,
  type TemplateSamples,
} from "~/lib/email/sample-emails.server";
import { serverEnv } from "~/lib/env.server";
import { LANGUAGE_NAMES } from "~/lib/i18n/languages";

import type { Route } from "./+types/dev-emails";

// Pinta cada plantilla de correo registrada con datos de ejemplo, en los dos
// idiomas y con su texto plano, sin la base: `?franja=lima|rojo|noche|clara`
// cambia la franja. Los textos de la página son de muestra, por eso van
// escritos aquí. En producción responde 404.
const NOT_FOUND_STATUS = 404;
const PAGE_PATH = "/dev/correos";

interface DevEmailsData {
  readonly templates: readonly TemplateSamples[];
  /** `null`: cada plantilla con su propia franja. */
  readonly band: EmailBandVariant | null;
}

export function loader({ request }: Route.LoaderArgs): DevEmailsData {
  const parsed = parseBandParam(
    new URL(request.url).searchParams.get("franja"),
  );
  if (serverEnv.appEnv === "production" || !parsed.ok) {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  const { siteOrigin } = serverEnv;
  return {
    templates: buildSampleList({ siteOrigin, band: parsed.band }),
    band: parsed.band ?? null,
  };
}

export function meta(): Route.MetaDescriptors {
  return [
    { title: "Correos · VolleyTip" },
    { name: "robots", content: "noindex" },
  ];
}

const BAND_LABELS: Readonly<Record<EmailBandVariant, string>> = {
  lime: "Lima",
  red: "Rojo",
  night: "Noche",
  light: "Clara",
};

const BAND_LINK_STYLES =
  "inline-flex min-h-11 items-center rounded-pill border-2 border-brand-night px-5 text-sm font-bold focused:outline-brand-night pressed:bg-brand-indigo pressed:text-brand-mist";
const CURRENT_BAND_STYLES = "bg-brand-night text-brand-mist";
const IDLE_BAND_STYLES = "hovered:bg-line-light";

function BandLinks({ band }: Pick<DevEmailsData, "band">): ReactElement {
  const options = [
    { value: null, label: "La de cada plantilla", to: PAGE_PATH },
    ...EMAIL_BAND_VARIANTS.map((variant) => ({
      value: variant,
      label: BAND_LABELS[variant],
      to: `${PAGE_PATH}?franja=${BAND_PARAMS[variant]}`,
    })),
  ];
  return (
    <nav aria-label="Franja" className="flex flex-wrap gap-2">
      {options.map(({ value, label, to }) => (
        <Link
          key={to}
          to={to}
          aria-current={value === band ? "page" : undefined}
          className={`${BAND_LINK_STYLES} ${
            value === band ? CURRENT_BAND_STYLES : IDLE_BAND_STYLES
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

// Antes de medir: más o menos lo que ocupa el correo de ejemplo.
const INITIAL_FRAME_HEIGHT = 480;

/** El correo en un marco del alto de su contenido, que cambia con el ancho. */
function EmailFrame({
  src,
  title,
}: {
  readonly src: string;
  readonly title: string;
}): ReactElement {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;
    const measure = (): void => {
      // Antes de cargar, el marco tiene un documento vacío.
      const measured = frame.contentDocument?.body?.scrollHeight ?? 0;
      if (measured > 0) setHeight(measured);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    frame.addEventListener("load", measure);
    // El correo pudo cargar antes de que la página hidratara.
    measure();
    return () => {
      observer.disconnect();
      frame.removeEventListener("load", measure);
    };
  }, []);

  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      data-measured={height === null ? undefined : true}
      height={height ?? INITIAL_FRAME_HEIGHT}
      className="block w-full rounded-card"
    />
  );
}

function EmailSampleCard({
  template,
  sample,
}: {
  readonly template: string;
  readonly sample: EmailSample;
}): ReactElement {
  const { language, subject, text, previewPath } = sample;
  const languageName = LANGUAGE_NAMES[language];
  return (
    <article className="flex min-w-0 flex-col gap-3">
      <h3 className="text-xs font-bold tracking-[0.12em] text-ink-subtle uppercase">
        {languageName}
      </h3>
      <div className="rounded-control bg-surface-light px-4 py-3 text-sm break-words">
        <p lang={language} className="font-bold">
          {subject}
        </p>
        <p className="text-ink-subtle">De: VolleyTip · team@volleytip.com</p>
      </div>
      <EmailFrame
        key={previewPath}
        src={previewPath}
        title={`Correo ${template} en ${languageName}`}
      />
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold focused:outline-brand-night hovered:underline pressed:text-brand-indigo">
          Ver en texto plano ({languageName})
        </summary>
        <pre
          lang={language}
          className="rounded-control bg-surface-light p-4 font-sans text-sm break-words whitespace-pre-wrap"
        >
          {text}
        </pre>
      </details>
    </article>
  );
}

export default function DevEmails({
  loaderData,
}: Route.ComponentProps): ReactElement {
  const { templates, band } = loaderData;
  return (
    <main className="min-h-screen bg-brand-mist px-4 py-8 text-brand-night [color-scheme:light] md:px-6">
      <div className="mx-auto flex max-w-7xl flex-col gap-8">
        <header className="flex flex-col gap-4">
          <h1 className="font-display text-[44px] leading-[0.95] uppercase">
            Correos de muestra
          </h1>
          <p className="max-w-[70ch] text-ink-subtle">
            Cada plantilla registrada, con datos de ejemplo, en los dos idiomas.
          </p>
          <BandLinks band={band} />
        </header>
        {templates.map(({ template, samples }) => (
          <section key={template} className="flex flex-col gap-4">
            <h2 className="font-display text-[28px] leading-[0.95] break-words uppercase">
              {template}
            </h2>
            <div className="grid items-start gap-8 lg:grid-cols-2">
              {samples.map((sample) => (
                <EmailSampleCard
                  key={sample.language}
                  template={template}
                  sample={sample}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
