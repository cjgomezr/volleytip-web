import type { ReactElement } from "react";
import { Link } from "react-router";

import { hasTipFilters, type TipListView } from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";

import { getButtonLinkClassName } from "../../button";
import { TEXT_LINK_STYLES } from "../messages/message-styles";
import { PanelPagination } from "../pagination";
import { PanelHeading } from "../panel-heading";
import { TipListFilters } from "./tip-list-filters";
import { TipListItem } from "./tip-list-item";

const EMPTY_CARD_STYLES =
  "mt-4 flex flex-col items-start rounded-card bg-surface-light p-5 md:p-6";
const EMPTY_TEXT_STYLES = "m-0 text-[16px] leading-[1.5] text-ink-subtle";

interface EntryPaths {
  readonly newPath: string;
  readonly importPath: string;
}

function ImportLink({ to }: { readonly to: string }): ReactElement {
  const translate = useTranslate();
  return (
    <Link to={to} className={getButtonLinkClassName("secondary", "light")}>
      {translate("panel.tips.import")}
    </Link>
  );
}

function NoTips({ newPath, importPath }: EntryPaths): ReactElement {
  const translate = useTranslate();
  return (
    <div className={`gap-4 ${EMPTY_CARD_STYLES}`}>
      <p className={EMPTY_TEXT_STYLES}>{translate("panel.tips.empty")}</p>
      <div className="flex flex-wrap gap-3">
        <Link
          to={newPath}
          className={getButtonLinkClassName("primary", "light")}
        >
          {translate("panel.tips.createFirst")}
        </Link>
        <ImportLink to={importPath} />
      </div>
    </div>
  );
}

function NoResults({ listPath }: { readonly listPath: string }): ReactElement {
  const translate = useTranslate();
  return (
    // El enlace ya trae aire debajo del texto: la tarjeta pone menos.
    <div className={`gap-2 pb-2 md:pb-3 ${EMPTY_CARD_STYLES}`}>
      <p className={EMPTY_TEXT_STYLES}>{translate("panel.tips.noResults")}</p>
      <Link to={listPath} className={TEXT_LINK_STYLES}>
        {translate("panel.tips.filters.clear")}
      </Link>
    </div>
  );
}

function Results({
  rows,
  total,
  page,
  pageCount,
  previousHref,
  nextHref,
}: Omit<TipListView, "query">): ReactElement {
  const translate = useTranslate();
  return (
    <>
      <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
        {rows.map((row) => (
          <TipListItem key={row.id} row={row} />
        ))}
      </ul>
      {pageCount > 1 ? (
        <PanelPagination
          label={translate("panel.tips.pages.label")}
          status={translate("panel.tips.pages.current", {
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

/** La lista de tips del panel (FR-060). Va dentro de `PanelShell`. */
export function TipListScreen({
  query,
  ...results
}: TipListView): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const listPath = getPanelPath("adminTips", language);
  const newPath = getPanelPath("adminTipNew", language);
  const importPath = getPanelPath("adminTipImport", language);
  const isFiltered = hasTipFilters(query);
  const isEmpty = results.rows.length === 0;
  const heading = <PanelHeading title={translate("panel.module.tips")} />;
  // Sin ningún tip no hay qué filtrar y solo se ofrece crear el primero.
  if (isEmpty && !isFiltered) {
    return (
      <div className="max-w-[900px]">
        {heading}
        <NoTips newPath={newPath} importPath={importPath} />
      </div>
    );
  }
  return (
    <div className="max-w-[900px]">
      {heading}
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          to={newPath}
          className={getButtonLinkClassName("primary", "light")}
        >
          {translate("panel.tips.new")}
        </Link>
        <ImportLink to={importPath} />
      </div>
      <TipListFilters
        query={query}
        listPath={listPath}
        canClear={isFiltered && !isEmpty}
      />
      {/* La región existe siempre: así un lector de pantalla anuncia cuántos
          quedan al filtrar. */}
      <p role="status" className="mt-5 mb-0 text-[14px] text-ink-subtle">
        {isEmpty
          ? null
          : translate("panel.tips.total", { count: results.total })}
      </p>
      {isEmpty ? <NoResults listPath={listPath} /> : <Results {...results} />}
    </div>
  );
}
