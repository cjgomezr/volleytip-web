import type { ReactElement } from "react";
import { Form, Link, useLocation } from "react-router";

import {
  TIP_IMPORT_ERROR_KEYS,
  type TipImportList,
  type TipImportOutcome,
  type TipImportView,
} from "~/lib/admin/tip-import";
import { TIP_PARAMS } from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { useOfflineGuard } from "~/lib/panel/use-offline-guard";
import { usePanelFetcher } from "~/lib/panel/use-panel-fetcher";

import { Button } from "../../button";
import { CARD_STYLES, TEXT_LINK_STYLES } from "../messages/message-styles";
import { PanelPagination } from "../pagination";
import { PanelHeading } from "../panel-heading";
import { UnsentNotice } from "../unsent-notice";
import { TipImportItem } from "./tip-import-item";
import { TipImportResult } from "./tip-import-result";

const NOTICE_STYLES = "m-0 text-[16px] leading-[1.5] text-ink-subtle";
const ERROR_STYLES =
  "m-0 text-[15px] leading-[1.5] font-bold text-brand-red-deep";

// Es un formulario GET a la misma pantalla: vuelve a preguntarle a Bunny y
// funciona sin JavaScript.
function BunnyUnavailable(): ReactElement {
  const translate = useTranslate();
  const offline = useOfflineGuard();
  const { pathname, search } = useLocation();
  const page = new URLSearchParams(search).get(TIP_PARAMS.page);
  return (
    <Form
      method="get"
      action={pathname}
      onSubmit={offline.onSubmit}
      className={`mt-4 flex flex-col items-start gap-4 ${CARD_STYLES}`}
    >
      <p role="alert" className={NOTICE_STYLES}>
        {translate("panel.tips.import.unavailable")}
      </p>
      {offline.isBlocked ? <UnsentNotice /> : null}
      {page === null ? null : (
        <input type="hidden" name={TIP_PARAMS.page} value={page} />
      )}
      <Button type="submit" zone="light">
        {translate("panel.tips.import.retry")}
      </Button>
    </Form>
  );
}

interface PickerProps {
  readonly list: TipImportList;
  readonly fetcher: ReturnType<typeof usePanelFetcher<TipImportOutcome>>;
}

function Picker({
  list: { videos, page },
  fetcher,
}: PickerProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const path = getPanelPath("adminTipImport", language);
  const status = fetcher.isSending ? undefined : fetcher.outcome?.status;
  return (
    <fetcher.Form
      method="post"
      // Sin JavaScript, la respuesta vuelve a pintar la misma página.
      action={page > 1 ? `${path}?${TIP_PARAMS.page}=${String(page)}` : path}
      onSubmit={(event) => {
        if (fetcher.isSending) event.preventDefault();
      }}
    >
      <ul
        aria-label={translate("panel.tips.import.list")}
        className="m-0 mt-3 flex list-none flex-col gap-3 p-0"
      >
        {videos.map((video) => (
          <TipImportItem key={video.id} video={video} />
        ))}
      </ul>
      <div className="mt-5 flex flex-col items-start gap-3">
        {fetcher.isUnsent ? <UnsentNotice /> : null}
        {status === "empty" || status === "bunnyDown" ? (
          <p role="alert" className={ERROR_STYLES}>
            {translate(TIP_IMPORT_ERROR_KEYS[status])}
          </p>
        ) : null}
        <Button
          type="submit"
          zone="light"
          submittingLabel={
            fetcher.isSending
              ? translate("panel.tips.import.submitting")
              : undefined
          }
        >
          {translate("panel.tips.import.submit")}
        </Button>
      </div>
    </fetcher.Form>
  );
}

function PendingVideos({ list, fetcher }: PickerProps): ReactElement {
  const translate = useTranslate();
  const { total, page, pageCount, previousHref, nextHref } = list;
  if (total === 0) {
    return (
      <div className={`mt-4 ${CARD_STYLES}`}>
        <p className={NOTICE_STYLES}>{translate("panel.tips.import.empty")}</p>
      </div>
    );
  }
  return (
    <>
      <p className="mt-4 mb-0 text-[14px] text-ink-subtle">
        {translate("panel.tips.import.pending", { count: total })}
      </p>
      {/* Cambiar de página empieza sin nada elegido. */}
      <Picker key={page} list={list} fetcher={fetcher} />
      {pageCount > 1 ? (
        <PanelPagination
          label={translate("panel.tips.import.pages.label")}
          status={translate("panel.tips.import.pages.current", {
            page,
            pageCount,
            total,
          })}
          previousLabel={translate("panel.tips.pages.previous")}
          nextLabel={translate("panel.tips.pages.next")}
          previousHref={previousHref}
          nextHref={nextHref}
        />
      ) : null}
    </>
  );
}

export interface TipImportScreenProps {
  readonly view: TipImportView;
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: TipImportOutcome;
}

/** "Importar de Bunny": los videos que todavía no son un tip (FR-017). Va
 * dentro de `PanelShell`. */
export function TipImportScreen({
  view,
  initialOutcome,
}: TipImportScreenProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  // El resultado sigue a la vista aunque Bunny deje de responder después.
  const fetcher = usePanelFetcher<TipImportOutcome>(initialOutcome);
  return (
    <div className="max-w-[900px]">
      <PanelHeading title={translate("panel.tips.import")} />
      <Link
        to={getPanelPath("adminTips", language)}
        className={`mt-2 ${TEXT_LINK_STYLES}`}
      >
        {translate("panel.tips.back")}
      </Link>
      <p className="mt-1 mb-0 text-[14px] leading-[1.5] text-ink-subtle">
        {translate("panel.tips.import.intro")}
      </p>
      <TipImportResult
        outcome={fetcher.isSending ? undefined : fetcher.outcome}
      />
      {view.status === "unavailable" ? (
        <BunnyUnavailable />
      ) : (
        <PendingVideos list={view} fetcher={fetcher} />
      )}
    </div>
  );
}
