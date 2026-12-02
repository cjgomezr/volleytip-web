import type { ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";

/** La dirección del tip en un campo, para quien no tiene JavaScript y no
 * puede usar el botón de compartir. Con JavaScript no se pinta. */
export function TipShareField({
  url,
}: {
  readonly url: string;
}): ReactElement {
  const translate = useTranslate();
  return (
    <noscript>
      <label className="mt-4 block text-[14px] font-semibold">
        {translate("tips.share.fieldLabel")}
        <input
          type="text"
          readOnly
          value={url}
          className="mt-1.5 block min-h-11 w-full rounded-card border border-ink-muted bg-transparent px-3 text-[16px] text-brand-mist"
        />
      </label>
    </noscript>
  );
}
