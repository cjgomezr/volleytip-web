import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router";

import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import type { TipDetail } from "~/lib/tip-detail.server";
import { getTipPath } from "~/lib/tips-path";

import { DISABLED_STYLES, TRANSITION_STYLES } from "../pressable-styles";

import type { TipSharing } from "./use-share-tip";

const ACTION_STYLES = `inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill border-2 text-[15px] font-bold no-underline ${TRANSITION_STYLES}`;
const NEIGHBOUR_STYLES = `${ACTION_STYLES} size-11 shrink-0 border-brand-mist text-brand-mist active:bg-brand-mist active:text-brand-night`;
const SHARE_STYLES = `${ACTION_STYLES} whitespace-nowrap border-brand-red bg-brand-red px-5 text-brand-night active:bg-brand-mist active:border-brand-mist`;

type Direction = "previous" | "next";

function Neighbour({
  direction,
  slug,
  language,
}: {
  readonly direction: Direction;
  readonly slug: string | null;
  readonly language: Language;
}): ReactElement {
  const translate = useTranslate();
  const isPrevious = direction === "previous";
  const label: ReactNode = (
    <>
      <span aria-hidden="true" className="text-[20px]">
        {isPrevious ? "←" : "→"}
      </span>
      <span className="sr-only">{translate(`tips.siblings.${direction}`)}</span>
    </>
  );
  // En el extremo el botón sigue a la vista, apagado, y lo anuncia como
  // no disponible (AC-025).
  if (slug === null) {
    return (
      <button
        type="button"
        disabled
        className={`${NEIGHBOUR_STYLES} ${DISABLED_STYLES}`}
      >
        {label}
      </button>
    );
  }
  return (
    <Link
      to={getTipPath(language, slug)}
      rel={isPrevious ? "prev" : "next"}
      className={`${NEIGHBOUR_STYLES} hover:border-brand-lime hover:text-brand-lime`}
    >
      {label}
    </Link>
  );
}

/** La barra fija de celular: Anterior, Compartir y Siguiente. Va pegada al
 * borde inferior dentro de la página, de modo que al final ocupa su propio
 * lugar y no tapa el contenido. */
export function TipMobileBar({
  tip,
  language,
  sharing,
}: {
  readonly tip: TipDetail;
  readonly language: Language;
  readonly sharing: TipSharing;
}): ReactElement {
  const translate = useTranslate();
  return (
    <nav
      data-tip-bar
      aria-label={translate("tips.bar.label")}
      className="sticky bottom-0 z-10 border-t border-brand-indigo bg-brand-night px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div className="flex items-center justify-between gap-2">
        <Neighbour
          direction="previous"
          slug={tip.previousSlug}
          language={language}
        />
        <button
          type="button"
          onClick={() => void sharing.share()}
          className={SHARE_STYLES}
        >
          {translate("tips.share.button")}
        </button>
        <Neighbour direction="next" slug={tip.nextSlug} language={language} />
      </div>
    </nav>
  );
}
