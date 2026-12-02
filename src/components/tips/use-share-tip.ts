import { useCallback, useEffect, useRef, useState } from "react";

import {
  readBrowserCapabilities,
  shareTip,
  type ShareableTip,
} from "~/lib/share-tip";

/** Cuánto dura a la vista el aviso de "enlace copiado". */
export const NOTICE_DURATION_MS = 4000;

/** Lo que la página avisa tras compartir. Compartir con el menú nativo o
 * cancelarlo no avisa nada: el sistema ya habló. */
export type ShareNotice = "copied" | "failed" | null;

export interface TipSharing {
  readonly notice: ShareNotice;
  readonly share: () => Promise<void>;
}

export function useShareTip(tip: ShareableTip): TipSharing {
  const [notice, setNotice] = useState<ShareNotice>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { title, url } = tip;

  useEffect(() => () => clearTimeout(timer.current), []);

  const share = useCallback(async (): Promise<void> => {
    // Vaciar primero hace que el texto cambie de vacío a lleno y el lector de
    // pantalla lo anuncie también la segunda vez.
    clearTimeout(timer.current);
    setNotice(null);
    const outcome = await shareTip({ title, url }, readBrowserCapabilities());
    if (outcome !== "copied" && outcome !== "failed") return;
    setNotice(outcome);
    timer.current = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
  }, [title, url]);
  return { notice, share };
}
