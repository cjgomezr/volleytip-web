import { useCallback, useState } from "react";

import {
  readBrowserCapabilities,
  shareTip,
  type ShareableTip,
} from "~/lib/share-tip";

/** Lo que la página avisa tras compartir. Compartir con el menú nativo o
 * cancelarlo no avisa nada: el sistema ya habló. */
export type ShareNotice = "copied" | "failed" | null;

export interface TipSharing {
  readonly notice: ShareNotice;
  readonly share: () => Promise<void>;
}

export function useShareTip(tip: ShareableTip): TipSharing {
  const [notice, setNotice] = useState<ShareNotice>(null);
  const { title, url } = tip;
  const share = useCallback(async (): Promise<void> => {
    const outcome = await shareTip({ title, url }, readBrowserCapabilities());
    setNotice(outcome === "copied" || outcome === "failed" ? outcome : null);
  }, [title, url]);
  return { notice, share };
}
