import type { ReactElement, RefObject } from "react";

import type { TipListOutcome } from "~/lib/admin/tips";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";

const NOTICE_KEYS = {
  published: "panel.tips.classify.notice.published",
  scheduled: "panel.tips.classify.notice.scheduled",
  notDraft: "panel.tips.classify.notice.notDraft",
  saved: null,
  unchanged: null,
  invalid: null,
} as const satisfies Record<TipListOutcome["status"], MessageKey | null>;

/** Lo que pasó con el tip que acaba de salir de los borradores. La región
 * existe siempre: así un lector de pantalla anuncia lo que llega. */
export function TipListNotice({
  departed,
  noticeRef,
}: {
  readonly departed: TipListOutcome | undefined;
  readonly noticeRef: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const translate = useTranslate();
  const key = departed === undefined ? null : NOTICE_KEYS[departed.status];
  return (
    <div
      ref={noticeRef}
      role="status"
      // Recibe el foco cuando no queda ninguna fila.
      tabIndex={-1}
      className="rounded-card focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-brand-night"
    >
      {departed === undefined || key === null ? null : (
        <p className="mt-4 mb-0 inline-flex max-w-full items-start gap-2 rounded-card bg-brand-lime px-4 py-2 text-[15px] leading-[1.5] font-bold [overflow-wrap:anywhere] text-brand-night">
          <span aria-hidden="true">✓</span>
          {translate(key, {
            title: departed.title ?? translate("panel.tips.untitled"),
          })}
        </p>
      )}
    </div>
  );
}
