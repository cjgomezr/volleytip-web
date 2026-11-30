import type { ReactElement } from "react";
import { Form, Link, useLocation, useNavigation } from "react-router";

import {
  TIP_IMPORT_ERROR_KEYS,
  type TipImportError,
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

function ImportError({
  error,
}: {
  readonly error: TipImportError;
}): ReactElement {
  const translate = useTranslate();
  return (
    <p role="alert" className={ERROR_STYLES}>
      {translate(TIP_IMPORT_ERROR_KEYS[error])}
    </p>
  );
}

// Es un formulario GET a la misma pantalla: vuelve a preguntarle a Bunny y
// funciona sin JavaScript.
function BunnyUnavailable(): ReactElement {
  const translate = useTranslate();
  const offline = useOfflineGuard();
  const { pathname, search } = useLocation();
  // Bunny puede tardar en responder, y si vuelve a fallar la pantalla queda
  // igual: el botón dice que se está intentando. Solo cuando se navega a esta
  // misma pantalla: irse a otra no es reintentar.
  const isRetrying = useNavigation().location?.pathname === pathname;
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
      <Button
        type="submit"
        zone="light"
        submittingLabel={
          isRetrying ? translate("panel.tips.import.retrying") : undefined
        }
      >
        {translate("panel.tips.import.retry")}
      </Button>
    </Form>
  );
}

interface PickerProps {
  readonly list: TipImportList;
  readonly fetcher: ReturnType<typeof usePanelFetcher<TipImportOutcome>>;
  readonly initialOutcome: TipImportOutcome | undefined;
}

/** El rechazo del último envío, si lo hubo. */
function readError({
  isSending,
  outcome,
}: PickerProps["fetcher"]): TipImportError | undefined {
  if (isSending || outcome === undefined) return undefined;
  return outcome.status === "imported" ? undefined : outcome.status;
}

function Picker({
  list: { videos, page },
  fetcher,
  initialOutcome,
}: PickerProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const path = getPanelPath("adminTipImport", language);
  const error = readError(fetcher);
  // Un envío que recargó la página (sin JavaScript, o antes de que cargara)
  // la abre arriba y el aviso va antes de la lista. Si no, va junto al botón
  // que se acaba de tocar.
  const isFromPageLoad = fetcher.outcome === initialOutcome;
  const notice = error === undefined ? null : <ImportError error={error} />;
  return (
    <fetcher.Form
      method="post"
      // Sin JavaScript, la respuesta vuelve a pintar la misma página.
      action={page > 1 ? `${path}?${TIP_PARAMS.page}=${String(page)}` : path}
      onSubmit={(event) => {
        if (fetcher.isSending) event.preventDefault();
      }}
    >
      {!isFromPageLoad || notice === null ? null : (
        <div className="mt-3">{notice}</div>
      )}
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
        {isFromPageLoad ? null : notice}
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

function PendingVideos(props: PickerProps): ReactElement {
  const { list } = props;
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
      <Picker key={page} {...props} />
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
        <PendingVideos
          list={view}
          fetcher={fetcher}
          initialOutcome={initialOutcome}
        />
      )}
    </div>
  );
}
