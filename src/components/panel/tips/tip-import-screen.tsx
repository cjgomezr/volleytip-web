import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { Form, Link, useLocation, useNavigation } from "react-router";

import {
  buildTipImportSearch,
  hasTipImportFilters,
  listTipImportParams,
  parseTipImportQuery,
  summarizePageSelection,
  TIP_IMPORT_ALL,
  TIP_IMPORT_ERROR_KEYS,
  TIP_IMPORT_FIELD,
  TIP_IMPORT_INTENT_FIELD,
  type TipImportError,
  type TipImportList,
  type TipImportOutcome,
  type TipImportView,
} from "~/lib/admin/tip-import";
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
import { TipImportFilters } from "./tip-import-filters";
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
  const kept = listTipImportParams(
    parseTipImportQuery(new URLSearchParams(search)),
  );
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
      {kept.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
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

interface PageSelectionState {
  readonly pickedCount: number;
  readonly pickableCount: number;
}

function listPickableBoxes(form: HTMLFormElement): HTMLInputElement[] {
  return Array.from(
    form.querySelectorAll<HTMLInputElement>(
      `input[name="${TIP_IMPORT_FIELD}"]:not(:disabled)`,
    ),
  );
}

function readSelection(form: HTMLFormElement): PageSelectionState {
  const boxes = listPickableBoxes(form);
  return {
    pickedCount: boxes.filter(({ checked }) => checked).length,
    pickableCount: boxes.length,
  };
}

const SNAPSHOT_SEPARATOR = "/";
const NOTHING_PICKED_SNAPSHOT = `0${SNAPSHOT_SEPARATOR}0`;

function parseSelection(snapshot: string): PageSelectionState {
  const [picked = "0", pickable = "0"] = snapshot.split(SNAPSHOT_SEPARATOR);
  return { pickedCount: Number(picked), pickableCount: Number(pickable) };
}

// El conteo sale de las casillas del formulario, que son la única verdad de
// lo elegido: se lee del documento al marcar y al cambiar la lista, sin
// copiarlo a un estado propio. El texto es la forma estable de un par de
// números para `useSyncExternalStore`.
function useSelection(form: RefObject<HTMLFormElement | null>): {
  selection: PageSelectionState;
  refresh: () => void;
} {
  const listeners = useRef(new Set<() => void>());
  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);
  const getSnapshot = (): string => {
    if (form.current === null) return NOTHING_PICKED_SNAPSHOT;
    const { pickedCount, pickableCount } = readSelection(form.current);
    return `${String(pickedCount)}${SNAPSHOT_SEPARATOR}${String(pickableCount)}`;
  };
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => NOTHING_PICKED_SNAPSHOT,
  );
  return {
    selection: parseSelection(snapshot),
    refresh: () => {
      for (const listener of listeners.current) listener();
    },
  };
}

const subscribeToNothing = (): (() => void) => () => undefined;

/** Lo que hace falta JavaScript para marcar de un golpe: sin él no se pinta. */
function PickPageBox({
  form,
  selection,
  onChange,
}: {
  readonly form: RefObject<HTMLFormElement | null>;
  readonly selection: PageSelectionState;
  readonly onChange: () => void;
}): ReactElement | null {
  const translate = useTranslate();
  const box = useRef<HTMLInputElement>(null);
  const isHydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const summary = summarizePageSelection(
    selection.pickedCount,
    selection.pickableCount,
  );
  useEffect(() => {
    if (box.current !== null) box.current.indeterminate = summary === "some";
  }, [summary, isHydrated]);
  if (!isHydrated || selection.pickableCount === 0) return null;
  function pickPage(event: ChangeEvent<HTMLInputElement>): void {
    if (form.current === null) return;
    for (const item of listPickableBoxes(form.current)) {
      item.checked = event.currentTarget.checked;
    }
    onChange();
  }
  return (
    <label className="mt-3 flex min-h-11 w-fit cursor-pointer items-center gap-3 text-[16px] font-bold has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-3 has-[input:focus-visible]:outline-brand-night">
      <input
        ref={box}
        type="checkbox"
        checked={summary === "all"}
        onChange={pickPage}
        className="m-0 size-6 cursor-pointer accent-brand-night focus-visible:outline-none"
      />
      {translate("panel.tips.import.pickPage")}
    </label>
  );
}

function Picker({
  list: { videos, query, readyCount },
  fetcher,
  initialOutcome,
}: PickerProps): ReactElement {
  const translate = useTranslate();
  const form = useRef<HTMLFormElement>(null);
  const { selection, refresh } = useSelection(form);
  const language = useLanguage();
  const path = getPanelPath("adminTipImport", language);
  const error = readError(fetcher);
  // Un envío que recargó la página (sin JavaScript, o antes de que cargara)
  // la abre arriba y el aviso va antes de la lista. Si no, va junto al botón
  // que se acaba de tocar.
  const isFromPageLoad = fetcher.outcome === initialOutcome;
  const notice = error === undefined ? null : <ImportError error={error} />;
  const submittingLabel = fetcher.isSending
    ? translate("panel.tips.import.submitting")
    : undefined;
  return (
    <fetcher.Form
      ref={form}
      method="post"
      // Sin JavaScript, la respuesta vuelve a pintar la misma página. De la
      // dirección sale también qué es "todos" cuando hay filtros.
      action={`${path}${buildTipImportSearch(query)}`}
      onChange={refresh}
      onSubmit={(event) => {
        if (fetcher.isSending) event.preventDefault();
      }}
    >
      {!isFromPageLoad || notice === null ? null : (
        <div className="mt-3">{notice}</div>
      )}
      <PickPageBox form={form} selection={selection} onChange={refresh} />
      <ul
        aria-label={translate("panel.tips.import.list")}
        className="m-0 mt-3 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-3 xl:grid-cols-4"
      >
        {videos.map((video) => (
          <TipImportItem key={video.id} video={video} />
        ))}
      </ul>
      <div className="mt-5 flex flex-col items-start gap-3">
        {/* Los dos botones envían el mismo formulario: "todos" lo dice con su
            nombre y valor, y el servidor lee la librería. */}
        {fetcher.isUnsent ? <UnsentNotice /> : null}
        {isFromPageLoad ? null : notice}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" zone="light" submittingLabel={submittingLabel}>
            {selection.pickedCount === 0
              ? translate("panel.tips.import.submit")
              : translate("panel.tips.import.submitCount", {
                  count: selection.pickedCount,
                })}
          </Button>
          {readyCount === 0 ? null : (
            <Button
              type="submit"
              variant="secondary"
              zone="light"
              name={TIP_IMPORT_INTENT_FIELD}
              value={TIP_IMPORT_ALL}
              submittingLabel={submittingLabel}
            >
              {translate("panel.tips.import.all", { count: readyCount })}
            </Button>
          )}
        </div>
      </div>
    </fetcher.Form>
  );
}

function EmptyCard({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className={`mt-4 flex flex-col items-start gap-3 ${CARD_STYLES}`}>
      {children}
    </div>
  );
}

function Matches(props: PickerProps): ReactElement {
  const { query, matching, page, pageCount, previousHref, nextHref } =
    props.list;
  const translate = useTranslate();
  return (
    <>
      {/* Cambiar de página o de filtro empieza sin nada elegido. */}
      <Picker key={buildTipImportSearch(query)} {...props} />
      {pageCount > 1 ? (
        <PanelPagination
          label={translate("panel.tips.import.pages.label")}
          status={translate("panel.tips.import.pages.current", {
            page,
            pageCount,
            total: matching,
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

function PendingVideos(props: PickerProps): ReactElement {
  const { query, total, matching } = props.list;
  const translate = useTranslate();
  const importPath = getPanelPath("adminTipImport", useLanguage());
  // Quitar los filtros deja el orden: no deja ningún video por fuera.
  const clearPath = `${importPath}${buildTipImportSearch({
    ...parseTipImportQuery(new URLSearchParams()),
    order: query.order,
  })}`;
  if (total === 0) {
    return (
      <EmptyCard>
        <p className={NOTICE_STYLES}>{translate("panel.tips.import.empty")}</p>
      </EmptyCard>
    );
  }
  const isFiltered = hasTipImportFilters(query);
  return (
    <>
      <TipImportFilters
        query={query}
        importPath={importPath}
        clearPath={isFiltered && matching > 0 ? clearPath : null}
      />
      <p className="mt-4 mb-0 text-[14px] text-ink-subtle">
        {isFiltered
          ? translate("panel.tips.import.matching", { matching, total })
          : translate("panel.tips.import.pending", { count: total })}
      </p>
      {matching === 0 ? (
        <EmptyCard>
          <p className={NOTICE_STYLES}>
            {translate("panel.tips.import.noMatches")}
          </p>
          <Link to={clearPath} className={TEXT_LINK_STYLES}>
            {translate("panel.tips.filters.clear")}
          </Link>
        </EmptyCard>
      ) : (
        <Matches {...props} />
      )}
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
    <div>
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
