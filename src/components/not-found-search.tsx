import { useId, type ReactElement } from "react";

import { TRANSITION_STYLES } from "~/components/pressable-styles";
import { getPagePath } from "~/lib/i18n/pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { MAX_TIP_QUERY_LENGTH, TIPS_PARAMETERS } from "~/lib/tips-query";

const INPUT_STYLES = `h-[54px] min-w-0 rounded-pill border border-ink-muted bg-transparent px-5 text-[16px] text-brand-mist placeholder:text-ink-muted hovered:border-brand-lime ${TRANSITION_STYLES}`;
const BUTTON_STYLES = `inline-flex min-h-[54px] cursor-pointer items-center justify-center rounded-pill border-0 bg-brand-red px-7 text-[16px] font-bold text-brand-night hovered:bg-brand-lime pressed:bg-brand-mist ${TRANSITION_STYLES}`;

/**
 * El buscador de tips del 404 (AC-028): un formulario `get` al listado, que
 * sirve sin JavaScript. Enviado vacío, el listado ignora el parámetro.
 */
export function NotFoundSearch(): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const id = useId();
  return (
    <form
      method="get"
      action={getPagePath("tips", language)}
      role="search"
      className="mt-8 flex max-w-[520px] flex-col gap-3 sm:flex-row"
    >
      <label htmlFor={id} className="sr-only">
        {translate("notFound.search.label")}
      </label>
      <input
        id={id}
        type="search"
        name={TIPS_PARAMETERS[language].query}
        maxLength={MAX_TIP_QUERY_LENGTH}
        placeholder={translate("notFound.search.placeholder")}
        className={`${INPUT_STYLES} flex-none sm:flex-1`}
      />
      <button type="submit" className={BUTTON_STYLES}>
        {translate("notFound.search.submit")}
      </button>
    </form>
  );
}
