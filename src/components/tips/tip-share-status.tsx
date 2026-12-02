import type { ReactElement } from "react";

import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";

import type { ShareNotice } from "./use-share-tip";

const NOTICE_KEYS: Readonly<
  Record<
    Exclude<ShareNotice, null>,
    Extract<MessageKey, `tips.share.${string}`>
  >
> = {
  copied: "tips.share.copied",
  failed: "tips.share.failed",
};

/** El aviso de "enlace copiado". La región existe desde el primer pintado,
 * vacía, para que el lector de pantalla anuncie el texto cuando llega. En
 * celular flota sobre la barra fija. */
export function TipShareStatus({
  notice,
}: {
  readonly notice: ShareNotice;
}): ReactElement {
  const translate = useTranslate();
  return (
    <p
      role="status"
      data-share-status
      className={
        notice === null
          ? "sr-only"
          : "fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-20 m-0 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-card bg-brand-lime px-4 py-3 text-center text-[14px] font-bold text-brand-night md:static md:mt-3 md:w-auto md:max-w-none md:translate-x-0 md:bg-transparent md:p-0 md:text-left md:text-brand-lime"
      }
    >
      {notice === null ? "" : translate(NOTICE_KEYS[notice])}
    </p>
  );
}
