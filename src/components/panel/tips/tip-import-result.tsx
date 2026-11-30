import { useEffect, useRef, type ReactElement } from "react";
import { Link } from "react-router";

import type { TipImportOutcome } from "~/lib/admin/tip-import";
import { buildTipListSearch } from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";

import { getButtonLinkClassName } from "../../button";
import { CARD_STYLES } from "../messages/message-styles";

type Imported = Extract<TipImportOutcome, { status: "imported" }>;

const DRAFTS_SEARCH = buildTipListSearch({
  search: "",
  state: "draft",
  fundamental: null,
  page: 1,
});

// Lima y la marca dicen que algo se logró: sin tips nuevos no van.
function Headline({
  createdCount,
}: Pick<Imported, "createdCount">): ReactElement {
  const translate = useTranslate();
  const hasCreated = createdCount > 0;
  return (
    <p
      className={`m-0 flex items-center gap-2 rounded-card px-4 py-2 font-bold text-brand-night ${hasCreated ? "bg-brand-lime" : "bg-brand-mist"}`}
    >
      {hasCreated ? <span aria-hidden="true">✓</span> : null}
      {translate("panel.tips.import.created", { count: createdCount })}
    </p>
  );
}

function Summary({
  createdCount,
  alreadyImported,
  unavailableCount,
}: Imported): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  return (
    <div
      className={`mt-4 flex flex-col items-start gap-3 text-[15px] leading-[1.5] ${CARD_STYLES}`}
    >
      <Headline createdCount={createdCount} />
      {alreadyImported.length === 0 ? null : (
        <div className="max-w-full [overflow-wrap:anywhere]">
          <p className="m-0 font-bold">
            {translate("panel.tips.import.alreadyImported")}
          </p>
          {/* Los títulos son los de Bunny, en español. */}
          <ul lang="es" className="m-0 mt-1 list-disc pl-5">
            {alreadyImported.map((title, index) => (
              // Dos videos pueden llamarse igual y la lista no cambia.
              <li key={`${String(index)}-${title}`}>{title}</li>
            ))}
          </ul>
        </div>
      )}
      {unavailableCount === 0 ? null : (
        <p className="m-0 flex items-start gap-2 font-semibold">
          <span aria-hidden="true">⚠</span>
          {translate("panel.tips.import.notImported", {
            count: unavailableCount,
          })}
        </p>
      )}
      <Link
        to={`${getPanelPath("adminTips", language)}${DRAFTS_SEARCH}`}
        className={getButtonLinkClassName("secondary", "light")}
      >
        {translate("panel.tips.import.seeDrafts")}
      </Link>
    </div>
  );
}

/** Cómo terminó una importación. Va arriba de la lista, y el foco va a ella:
 * el botón que envió queda al final de la página. */
export function TipImportResult({
  outcome,
}: {
  readonly outcome: TipImportOutcome | undefined;
}): ReactElement {
  const region = useRef<HTMLDivElement>(null);
  const imported = outcome?.status === "imported" ? outcome : undefined;
  useEffect(() => {
    if (imported !== undefined) region.current?.focus();
  }, [imported]);
  return (
    // La región existe siempre: un lector de pantalla solo anuncia lo que
    // cambia dentro de una región que ya estaba en la página.
    <div
      ref={region}
      role="status"
      tabIndex={-1}
      className="rounded-card focus:outline-brand-night"
    >
      {imported === undefined ? null : <Summary {...imported} />}
    </div>
  );
}
