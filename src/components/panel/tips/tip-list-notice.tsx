import type { ReactElement, RefObject } from "react";

import type { TipListOutcome } from "~/lib/admin/tips";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";

// Un envío rechazado no saca ninguna fila: lo explica la propia fila.
const NOTICE_KEYS = {
  published: "panel.tips.classify.notice.published",
  scheduled: "panel.tips.classify.notice.scheduled",
  notDraft: "panel.tips.classify.notice.notDraft",
  saved: "panel.tips.classify.notice.saved",
  unchanged: "panel.tips.classify.notice.saved",
  invalid: null,
} as const satisfies Record<TipListOutcome["status"], MessageKey | null>;

/** Lo que pasó con los tips que salieron de la lista. La región existe
 * siempre: así un lector de pantalla anuncia lo que llega. */
export function TipListNotice({
  departed,
  noticeRef,
}: {
  readonly departed: readonly TipListOutcome[];
  readonly noticeRef: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const translate = useTranslate();
  return (
    <div
      ref={noticeRef}
      role="status"
      // Cada aviso nuevo se anuncia sin repetir los anteriores.
      aria-atomic="false"
      // Recibe el foco cuando no queda ninguna fila.
      tabIndex={-1}
      className="flex flex-col items-start rounded-card focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-brand-night"
    >
      {departed.map(({ tipId, title, status }) => {
        const key = NOTICE_KEYS[status];
        return key === null ? null : (
          <p
            key={tipId}
            className="mt-4 mb-0 inline-flex max-w-full items-start gap-2 rounded-card bg-brand-lime px-4 py-2 text-[15px] leading-[1.5] font-bold [overflow-wrap:anywhere] text-brand-night"
          >
            <span aria-hidden="true">✓</span>
            {translate(key, {
              title: title ?? translate("panel.tips.untitled"),
            })}
          </p>
        );
      })}
    </div>
  );
}
