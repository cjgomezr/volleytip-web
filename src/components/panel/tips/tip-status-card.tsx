import type { ReactElement } from "react";

import {
  FEATURED_FIELD,
  type TipEditorOutcome,
  type TipEditorView,
  type TipStatusOutcome,
} from "~/lib/admin/tip-editor";
import type { PanelTipState } from "~/lib/admin/tips";
import { getPanelPath, type PanelPageId } from "~/lib/i18n/panel-pages";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import {
  usePanelFetcher,
  type PanelFetcher,
} from "~/lib/panel/use-panel-fetcher";
import { usePreloadSubmission } from "~/lib/panel/use-preload-submission";

import { Button } from "../../button";
import { CARD_STYLES } from "../messages/message-styles";
import { UnsentNotice } from "../unsent-notice";
import { TipStateBadge } from "./tip-state-badge";

const STATE_NOTICE_KEYS = {
  draft: "panel.tips.editor.draftNotice",
  published: "panel.tips.editor.publishedNotice",
  scheduled: "panel.tips.editor.scheduledNotice",
  retired: "panel.tips.editor.retiredNotice",
} as const satisfies Record<PanelTipState, MessageKey>;

const NOTICE_KEYS = {
  retired: "panel.tips.editor.notice.retired",
  featured: "panel.tips.editor.notice.featured",
  unfeatured: "panel.tips.editor.notice.unfeatured",
  unchanged: "panel.siteTexts.unchanged",
  refused: "panel.tips.editor.notice.refused",
} as const satisfies Record<TipStatusOutcome["status"], MessageKey>;

/** Lo que de una respuesta toca a estos botones. Sin JavaScript llega
 * cualquiera de las del editor. */
function pickStatusOutcome(
  outcome: TipEditorOutcome | undefined,
): TipStatusOutcome | undefined {
  switch (outcome?.status) {
    case "retired":
    case "featured":
    case "unfeatured":
    case "refused":
      return { status: outcome.status };
    default:
      return undefined;
  }
}

interface StatusButtonProps {
  readonly fetcher: PanelFetcher<TipStatusOutcome>;
  readonly page: PanelPageId;
  readonly tipId: string;
  readonly label: string;
  /** Lo que envía el botón de destacar. */
  readonly featured?: "true" | "false";
}

function StatusButton({
  fetcher,
  page,
  tipId,
  label,
  featured,
}: StatusButtonProps): ReactElement {
  const language = useLanguage();
  return (
    <fetcher.Form
      method="post"
      action={getPanelPath(page, language, { tipId })}
      // Un envío nuevo cancelaría el que está en curso.
      onSubmit={(event) => {
        if (fetcher.isSending) event.preventDefault();
      }}
    >
      {featured === undefined ? null : (
        <input type="hidden" name={FEATURED_FIELD} value={featured} />
      )}
      <Button type="submit" variant="secondary" zone="light">
        {label}
      </Button>
    </fetcher.Form>
  );
}

function StateSummary({
  state,
  isFeatured,
  scheduledFor,
}: Pick<TipEditorView, "state" | "isFeatured" | "scheduledFor">): ReactElement {
  const translate = useTranslate();
  return (
    <>
      <TipStateBadge state={state} />
      <p className="m-0 text-[15px] leading-[1.5]">
        {translate(STATE_NOTICE_KEYS[state])}
        {scheduledFor === null ? null : (
          <>
            {" "}
            <time dateTime={scheduledFor.dateTime} className="font-bold">
              {scheduledFor.text}
            </time>
          </>
        )}
      </p>
      {isFeatured ? (
        <p className="m-0 flex items-start gap-2 text-[15px] leading-[1.5] font-bold">
          <span aria-hidden="true">★</span>
          {translate("panel.tips.editor.isFeatured")}
        </p>
      ) : null}
    </>
  );
}

type TipStatusCardProps = Pick<
  TipEditorView,
  "tipId" | "state" | "isFeatured" | "scheduledFor"
> & {
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: TipEditorOutcome;
};

/** En qué estado está el tip, con los botones de retirar y destacar. No hay
 * forma de borrarlo. */
export function TipStatusCard({
  tipId,
  initialOutcome,
  ...summary
}: TipStatusCardProps): ReactElement {
  const translate = useTranslate();
  const fetcher = usePanelFetcher<TipStatusOutcome>(
    pickStatusOutcome(initialOutcome),
  );
  usePreloadSubmission("adminTipRetire");
  usePreloadSubmission("adminTipFeature");
  const { state, isFeatured } = summary;
  const outcome = fetcher.isSending ? undefined : fetcher.outcome;
  const shared = { fetcher, tipId };
  return (
    <div
      data-tip-status
      className={`flex flex-col items-start gap-3 ${CARD_STYLES}`}
    >
      <StateSummary {...summary} />
      <div className="flex flex-wrap gap-2">
        {state === "published" || state === "scheduled" ? (
          <StatusButton
            {...shared}
            page="adminTipRetire"
            label={translate("panel.tips.editor.retire")}
          />
        ) : null}
        <StatusButton
          {...shared}
          page="adminTipFeature"
          featured={isFeatured ? "false" : "true"}
          label={translate(
            isFeatured
              ? "panel.tips.editor.unfeature"
              : "panel.tips.editor.feature",
          )}
        />
      </div>
      {fetcher.isUnsent ? <UnsentNotice /> : null}
      {/* La región existe siempre: un lector de pantalla solo anuncia lo que
          cambia dentro de una región que ya estaba en la página. */}
      <div role="status">
        {outcome === undefined ? null : (
          <p className="m-0 text-[15px] leading-[1.5] font-bold">
            {translate(NOTICE_KEYS[outcome.status])}
          </p>
        )}
      </div>
    </div>
  );
}
