import type { ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";

// El color acompaña al texto, que es el que dice el estado. Sobre lima el
// texto va en noche.
export function ReplyTemplateStatusBadge({
  isActive,
}: {
  readonly isActive: boolean;
}): ReactElement {
  const translate = useTranslate();
  const styles = isActive
    ? "bg-brand-lime text-brand-night"
    : "bg-brand-night text-brand-mist";
  return (
    <span
      data-template-status={isActive ? "active" : "inactive"}
      className={`inline-block rounded-pill px-3 py-1 text-[13px] leading-[1.4] font-bold ${styles}`}
    >
      {translate(
        isActive
          ? "panel.replyTemplates.status.active"
          : "panel.replyTemplates.status.inactive",
      )}
    </span>
  );
}
