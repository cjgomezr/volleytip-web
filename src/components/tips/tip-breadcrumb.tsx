import type { ReactElement } from "react";
import { Link } from "react-router";

import { langFor } from "~/lib/i18n/lang-for";
import type { Language } from "~/lib/i18n/languages";
import { getPagePath } from "~/lib/i18n/pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import type { TipDetail } from "~/lib/tip-detail.server";
import { TIP_FUNDAMENTAL_NAME_KEYS } from "~/lib/tips";
import { getTipsListPath } from "~/lib/tips-path";

import { TRANSITION_STYLES } from "../pressable-styles";

// 44 px de alto y, en celular, de ancho: zona de toque mínima.
const LINK_STYLES = `inline-flex min-h-11 items-center underline max-md:min-w-11 max-md:justify-center hover:text-brand-lime active:text-brand-lime ${TRANSITION_STYLES}`;

// "Tips" es bastante más corto que su zona de toque: en celular esta sobresale
// hacia los lados sin correr el texto del borde ni separarlo de lo que sigue.
const ROOT_LINK_STYLES = "max-md:-mx-2";

function Separator(): ReactElement {
  return <span aria-hidden="true">/</span>;
}

/** "Tips / [fundamento] / [título]". */
export function TipBreadcrumb({
  tip,
  language,
}: {
  readonly tip: TipDetail;
  readonly language: Language;
}): ReactElement {
  const translate = useTranslate();
  const filtered = { fundamental: tip.fundamental, query: "", page: 1 };
  return (
    <nav aria-label={translate("tips.detail.breadcrumb")}>
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 p-0 text-[14px] text-ink-muted">
        <li className="flex items-center">
          <Link
            to={getPagePath("tips", language)}
            className={`${LINK_STYLES} ${ROOT_LINK_STYLES}`}
          >
            {translate("tips.heading")}
          </Link>
        </li>
        <li className="flex items-center gap-2">
          <Separator />
          <Link
            to={getTipsListPath(language, filtered)}
            className={LINK_STYLES}
          >
            {translate(TIP_FUNDAMENTAL_NAME_KEYS[tip.fundamental])}
          </Link>
        </li>
        {/* La barra va con el título: si este baja de línea, baja con él. */}
        <li className="flex min-w-0 items-start gap-2 break-words text-brand-mist">
          <Separator />
          <span
            className="min-w-0"
            aria-current="page"
            lang={langFor(tip.textLanguages.title, language)}
          >
            {tip.text.title}
          </span>
        </li>
      </ol>
    </nav>
  );
}
