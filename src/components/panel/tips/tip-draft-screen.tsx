import type { ReactElement } from "react";
import { Link } from "react-router";

import type { TipDraftView } from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";

import { CARD_STYLES, TEXT_LINK_STYLES } from "../messages/message-styles";
import { PanelHeading } from "../panel-heading";
import { TipStateBadge } from "./tip-state-badge";

/** La dirección de edición de un tip. El editor llega con el ticket #154:
 * por ahora muestra qué quedó guardado. Va dentro de `PanelShell`. */
export function TipDraftScreen({
  title,
  slug,
  state,
}: TipDraftView): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  return (
    <div className="max-w-[640px]">
      <PanelHeading
        title={title ?? translate("panel.tips.untitled")}
        isLongTitle
        // El título es el español.
        titleLanguage={title === null || language === "es" ? undefined : "es"}
      />
      <Link
        to={getPanelPath("adminTips", language)}
        className={`mt-2 ${TEXT_LINK_STYLES}`}
      >
        {translate("panel.tips.back")}
      </Link>
      <div className={`mt-3 flex flex-col items-start gap-3 ${CARD_STYLES}`}>
        <TipStateBadge state={state} />
        <p className="m-0 text-[14px] leading-[1.5] [overflow-wrap:anywhere]">
          <span className="text-ink-subtle">
            {translate("panel.tips.draft.slug")}
          </span>{" "}
          <span className="font-bold">{slug}</span>
        </p>
        <p className="m-0 text-[15px] leading-[1.5]">
          {translate("panel.tips.draft.noEditor")}
        </p>
      </div>
    </div>
  );
}
