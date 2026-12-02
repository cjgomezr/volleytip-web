import type { ReactElement } from "react";

import { Button } from "~/components/button";
import { useTranslate } from "~/lib/i18n/translations-context";

import { TipShareField } from "./tip-share-field";
import { TipShareStatus } from "./tip-share-status";
import type { TipSharing } from "./use-share-tip";

const TIKTOK_LINK_STYLES =
  "inline-flex min-h-11 items-center rounded-pill border-2 border-brand-mist px-6 font-bold text-brand-mist no-underline hover:border-brand-lime hover:text-brand-lime active:bg-brand-mist active:text-brand-night transition-colors motion-reduce:transition-none";

/** "Compartir tip" y "Ver en TikTok" junto al título, en pantallas anchas. En
 * celular los reemplaza la barra fija; "Ver en TikTok" se queda, porque la
 * barra no lo lleva. */
export function TipActions({
  sharing,
  tiktokUrl,
  shareUrl,
}: {
  readonly sharing: TipSharing;
  readonly tiktokUrl: string | null;
  readonly shareUrl: string;
}): ReactElement {
  const translate = useTranslate();
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="max-md:hidden">
          <Button onClick={() => void sharing.share()}>
            {translate("tips.share.button")}
          </Button>
        </span>
        {tiktokUrl === null ? null : (
          <a
            href={tiktokUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={TIKTOK_LINK_STYLES}
          >
            {translate("tips.tiktok.button")}
            <span className="sr-only">{translate("tips.tiktok.newTab")}</span>
          </a>
        )}
      </div>
      <TipShareStatus notice={sharing.notice} />
      <TipShareField url={shareUrl} />
    </div>
  );
}
