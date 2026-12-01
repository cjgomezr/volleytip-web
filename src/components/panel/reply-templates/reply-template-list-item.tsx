import type { ReactElement } from "react";
import { Link, useFetcher } from "react-router";

import {
  DIRECTION_FIELD,
  type ReplyTemplateLanguage,
  type ReplyTemplateRowView,
} from "~/lib/admin/reply-templates";
import { getPanelPath, type PanelPageId } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";

import { Button, getButtonLinkClassName } from "../../button";
import { ReplyTemplateStatusBadge } from "./reply-template-status-badge";

interface ActionButtonProps {
  /** La llave del envío que comparten los botones de la lista. */
  readonly fetcherKey: string;
  readonly page: PanelPageId;
  readonly templateId: string;
  /** Con él se busca a quién darle el foco después del envío. */
  readonly control: "up" | "down" | "status";
  readonly text: string;
  readonly label: string;
  readonly isDisabled?: boolean;
}

function ActionButton({
  fetcherKey,
  page,
  templateId,
  control,
  text,
  label,
  isDisabled = false,
}: ActionButtonProps): ReactElement {
  const translate = useTranslate();
  const action = getPanelPath(page, useLanguage(), { templateId });
  // El resultado lo lee la lista con `usePanelFetcher`; aquí hace falta saber
  // qué se está enviando.
  const fetcher = useFetcher({ key: fetcherKey });
  const isBusy = fetcher.state !== "idle";
  const isSending =
    isBusy &&
    fetcher.formAction === action &&
    (control === "status" ||
      fetcher.formData?.get(DIRECTION_FIELD) === control);
  return (
    <fetcher.Form
      method="post"
      action={action}
      data-template-action={control}
      // Un envío nuevo cancelaría el que está en curso, que podría no llegar a
      // guardarse.
      onSubmit={(event) => {
        if (isBusy) event.preventDefault();
      }}
    >
      {control === "status" ? null : (
        <input type="hidden" name={DIRECTION_FIELD} value={control} />
      )}
      <Button
        type="submit"
        variant="secondary"
        zone="light"
        aria-label={label}
        isDisabled={isDisabled}
        submittingLabel={
          isSending ? translate("panel.siteTexts.saving") : undefined
        }
      >
        {text}
      </Button>
    </fetcher.Form>
  );
}

export interface ReplyTemplateListItemProps {
  readonly row: ReplyTemplateRowView;
  readonly language: ReplyTemplateLanguage;
  /** Su lugar dentro de su idioma, desde 1. */
  readonly position: number;
  readonly isLast: boolean;
  readonly fetcherKey: string;
  /** El envío de uno de sus botones llegó incompleto. */
  readonly hasError: boolean;
}

function ItemActions({
  row,
  language,
  position,
  isLast,
  fetcherKey,
}: Omit<ReplyTemplateListItemProps, "hasError">): ReactElement {
  const translate = useTranslate();
  const panelLanguage = useLanguage();
  const shared = { fetcherKey, templateId: row.id };
  // El número se repite entre idiomas: el nombre accesible dice cuál.
  const names = { number: position, language: language.name };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        to={getPanelPath("adminReplyTemplate", panelLanguage, {
          templateId: row.id,
        })}
        aria-label={translate("panel.replyTemplates.editLabel", names)}
        className={getButtonLinkClassName("secondary", "light")}
      >
        {translate("panel.replyTemplates.edit")}
      </Link>
      <ActionButton
        {...shared}
        page="adminReplyTemplateMove"
        control="up"
        text={translate("panel.replyTemplates.up")}
        label={translate("panel.replyTemplates.upLabel", names)}
        isDisabled={position === 1}
      />
      <ActionButton
        {...shared}
        page="adminReplyTemplateMove"
        control="down"
        text={translate("panel.replyTemplates.down")}
        label={translate("panel.replyTemplates.downLabel", names)}
        isDisabled={isLast}
      />
      <ActionButton
        {...shared}
        page={
          row.isActive
            ? "adminReplyTemplateDeactivate"
            : "adminReplyTemplateActivate"
        }
        control="status"
        text={translate(
          row.isActive
            ? "panel.replyTemplates.deactivate"
            : "panel.replyTemplates.activate",
        )}
        label={translate(
          row.isActive
            ? "panel.replyTemplates.deactivateLabel"
            : "panel.replyTemplates.activateLabel",
          names,
        )}
      />
    </div>
  );
}

/** Una plantilla de la lista, con su estado y sus botones. No hay forma de
 * borrarla. */
export function ReplyTemplateListItem({
  hasError,
  ...item
}: ReplyTemplateListItemProps): ReactElement {
  const translate = useTranslate();
  const { row, language, position } = item;
  return (
    <li
      data-template-row={row.id}
      className="flex min-w-0 flex-col gap-3 rounded-card bg-surface-light p-4 md:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-display text-[26px] leading-none">
          {position}
        </span>
        <ReplyTemplateStatusBadge isActive={row.isActive} />
      </div>
      <h3
        lang={language.code}
        className="m-0 text-[17px] leading-[1.4] font-bold [overflow-wrap:anywhere]"
      >
        {row.name}
      </h3>
      <ItemActions {...item} />
      {hasError ? (
        <p
          role="alert"
          className="m-0 text-[14px] leading-[1.5] font-bold text-brand-red-deep"
        >
          <span aria-hidden="true">⚠ </span>
          {translate("panel.replyTemplates.error.malformed")}
        </p>
      ) : null}
    </li>
  );
}
