import type { ReactElement } from "react";

import { TIP_STATE_LABEL_KEYS, type PanelTipState } from "~/lib/admin/tips";
import { useTranslate } from "~/lib/i18n/translations-context";

// El color acompaña al texto, que es el que dice el estado. Sobre lima el
// texto va en noche.
const STATE_STYLES: Record<PanelTipState, string> = {
  draft: "bg-brand-mist text-brand-night",
  published: "bg-brand-lime text-brand-night",
  scheduled: "bg-brand-indigo text-brand-mist",
  retired: "bg-brand-night text-brand-mist",
};

export function TipStateBadge({
  state,
}: {
  readonly state: PanelTipState;
}): ReactElement {
  const translate = useTranslate();
  return (
    <span
      data-tip-state={state}
      className={`inline-block rounded-pill px-3 py-1 text-[13px] leading-[1.4] font-bold ${STATE_STYLES[state]}`}
    >
      {translate(TIP_STATE_LABEL_KEYS[state])}
    </span>
  );
}
