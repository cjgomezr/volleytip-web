import type { ReactElement } from "react";
import { Link } from "react-router";

import type { Language } from "~/lib/i18n/languages";
import { useTranslate } from "~/lib/i18n/translations-context";
import type { TipDetail } from "~/lib/tip-detail.server";
import { TIP_FUNDAMENTAL_NAME_KEYS } from "~/lib/tips";
import { getTipPath } from "~/lib/tips-path";

import { TRANSITION_STYLES } from "../pressable-styles";

const LINK_STYLES = `inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold no-underline hover:text-brand-lime active:text-brand-lime ${TRANSITION_STYLES}`;

/** "Anterior", "Tip 3 de N" y "Siguiente", dentro del fundamento del tip. En
 * el primero y en el último falta el enlace que no lleva a nada (AC-025). */
export function TipSiblingNav({
  tip,
  language,
}: {
  readonly tip: TipDetail;
  readonly language: Language;
}): ReactElement {
  const translate = useTranslate();
  const { previousSlug, nextSlug, position, total } = tip;
  const fundamental = translate(TIP_FUNDAMENTAL_NAME_KEYS[tip.fundamental]);
  return (
    <nav
      aria-label={translate("tips.siblings.label", {
        fundamental: fundamental.toLocaleLowerCase(language),
      })}
      className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3 max-md:hidden"
    >
      <span className="justify-self-start">
        {previousSlug === null ? null : (
          <Link
            to={getTipPath(language, previousSlug)}
            rel="prev"
            className={`${LINK_STYLES} text-ink-muted`}
          >
            <span aria-hidden="true">←</span>
            {translate("tips.siblings.previous")}
          </Link>
        )}
      </span>
      <span className="text-[13px] font-semibold text-ink-muted">
        {translate("tips.siblings.position", { position, total })}
      </span>
      <span className="justify-self-end">
        {nextSlug === null ? null : (
          <Link
            to={getTipPath(language, nextSlug)}
            rel="next"
            className={`${LINK_STYLES} text-brand-mist`}
          >
            {translate("tips.siblings.next")}
            <span aria-hidden="true">→</span>
          </Link>
        )}
      </span>
    </nav>
  );
}
