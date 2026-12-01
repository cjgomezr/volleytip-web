import { useId, type ReactElement } from "react";
import { Link } from "react-router";

import type {
  ReplyTemplateGroupView,
  ReplyTemplateListOutcome,
  ReplyTemplateListView,
} from "~/lib/admin/reply-templates";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { usePanelFetcher } from "~/lib/panel/use-panel-fetcher";
import { usePreloadSubmission } from "~/lib/panel/use-preload-submission";

import { getButtonLinkClassName } from "../../button";
import { PanelHeading } from "../panel-heading";
import { UnsentNotice } from "../unsent-notice";
import { ReplyTemplateListItem } from "./reply-template-list-item";
import { useReplyTemplateFocus } from "./use-reply-template-focus";

function useNoticeText(
  outcome: ReplyTemplateListOutcome | undefined,
  hasCreated: boolean,
): string | undefined {
  const translate = useTranslate();
  if (outcome === undefined) {
    return hasCreated
      ? translate("panel.replyTemplates.notice.created")
      : undefined;
  }
  switch (outcome.status) {
    case "activated":
      return translate("panel.replyTemplates.notice.activated");
    case "deactivated":
      return translate("panel.replyTemplates.notice.deactivated");
    case "moved":
      return translate("panel.replyTemplates.notice.moved", {
        number: outcome.position,
      });
    case "unchanged":
      return translate("panel.replyTemplates.notice.unchanged");
    case "invalid":
      return undefined;
  }
}

// La región existe siempre: un lector de pantalla solo anuncia lo que cambia
// dentro de una región que ya estaba en la página.
function Notice({ text }: { readonly text?: string }): ReactElement {
  return (
    <div role="status">
      {text === undefined ? null : (
        <p className="mt-4 mb-0 inline-flex items-center gap-2 rounded-pill bg-brand-lime px-4 py-2 text-[15px] font-bold text-brand-night">
          <span aria-hidden="true">✓</span>
          {text}
        </p>
      )}
    </div>
  );
}

function EmptyList({ newPath }: { readonly newPath: string }): ReactElement {
  const translate = useTranslate();
  return (
    <div className="mt-5 flex flex-col items-start gap-4 rounded-card bg-surface-light p-5 md:p-6">
      <p className="m-0 text-[16px] leading-[1.5] text-ink-subtle">
        {translate("panel.replyTemplates.empty")}
      </p>
      <Link to={newPath} className={getButtonLinkClassName("primary", "light")}>
        {translate("panel.replyTemplates.createFirst")}
      </Link>
    </div>
  );
}

interface LanguageGroupProps {
  readonly group: ReplyTemplateGroupView;
  readonly fetcherKey: string;
  readonly outcome: ReplyTemplateListOutcome | undefined;
}

function LanguageGroup({
  group,
  fetcherKey,
  outcome,
}: LanguageGroupProps): ReactElement {
  const translate = useTranslate();
  const headingId = useId();
  const { templates, ...language } = group;
  return (
    <section aria-labelledby={headingId} className="mt-6">
      <h2
        id={headingId}
        lang={language.code}
        className="m-0 font-display text-[28px] leading-[0.95] uppercase"
      >
        {language.name}
      </h2>
      {templates.length === 0 ? (
        <p className="mt-3 mb-0 text-[14px] leading-[1.5] text-ink-subtle">
          {translate("panel.replyTemplates.emptyLanguage")}
        </p>
      ) : (
        <ol className="mt-3 mb-0 flex list-none flex-col gap-3 p-0">
          {templates.map((row, index) => (
            <ReplyTemplateListItem
              key={row.id}
              row={row}
              language={language}
              position={index + 1}
              isLast={index === templates.length - 1}
              fetcherKey={fetcherKey}
              hasError={
                outcome?.status === "invalid" && outcome.templateId === row.id
              }
            />
          ))}
        </ol>
      )}
    </section>
  );
}

export interface ReplyTemplateListScreenProps extends ReplyTemplateListView {
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: ReplyTemplateListOutcome;
}

/** Las plantillas de respuesta del panel (FR-064), agrupadas por idioma. Va
 * dentro de `PanelShell`. */
export function ReplyTemplateListScreen({
  groups,
  createdId,
  initialOutcome,
}: ReplyTemplateListScreenProps): ReactElement {
  const translate = useTranslate();
  const newPath = getPanelPath("adminReplyTemplateNew", useLanguage());
  // Un solo envío para todos los botones: lo último que pasó es lo que se
  // anuncia.
  const fetcherKey = useId();
  const answer = usePanelFetcher<ReplyTemplateListOutcome>(
    initialOutcome,
    fetcherKey,
  );
  usePreloadSubmission("adminReplyTemplateMove");
  usePreloadSubmission("adminReplyTemplateActivate");
  usePreloadSubmission("adminReplyTemplateDeactivate");
  // Mientras envía no se muestra el resultado anterior, así se vuelve a
  // anunciar el nuevo aunque diga lo mismo.
  const outcome = answer.isSending ? undefined : answer.outcome;
  const containerRef = useReplyTemplateFocus(outcome);
  // Tras un envío que no llegó, lo anterior ya no es lo último que pasó.
  const isSettled = !answer.isSending && !answer.isUnsent;
  const notice = useNoticeText(outcome, isSettled && createdId !== null);
  const isEmpty = groups.every(({ templates }) => templates.length === 0);
  return (
    <div ref={containerRef} className="max-w-[900px]">
      <PanelHeading title={translate("panel.module.replyTemplates")} />
      {isEmpty ? null : (
        <>
          <p className="mt-3 mb-4 text-[14px] leading-[1.5] text-ink-subtle">
            {translate("panel.replyTemplates.intro")}
          </p>
          <Link
            to={newPath}
            className={getButtonLinkClassName("primary", "light")}
          >
            {translate("panel.replyTemplates.new")}
          </Link>
        </>
      )}
      <Notice text={notice} />
      {answer.isUnsent ? (
        <div className="mt-4">
          <UnsentNotice />
        </div>
      ) : null}
      {isEmpty ? (
        <EmptyList newPath={newPath} />
      ) : (
        groups.map((group) => (
          <LanguageGroup
            key={group.code}
            group={group}
            fetcherKey={fetcherKey}
            outcome={outcome}
          />
        ))
      )}
    </div>
  );
}
