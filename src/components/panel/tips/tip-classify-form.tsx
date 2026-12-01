import { useState, type ReactElement } from "react";
import { useLocation } from "react-router";

import { TIP_FIELD_ERROR_KEYS } from "~/lib/admin/tip-editor";
import {
  TIP_REQUIREMENT_KEYS,
  type TipListOutcome,
  type TipPublishRequirement,
  type TipRowError,
  type TipRowView,
} from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { usePanelFetcher } from "~/lib/panel/use-panel-fetcher";
import {
  TIP_FUNDAMENTAL_NAME_KEYS,
  TIP_FUNDAMENTALS,
  TIP_LEVEL_NAME_KEYS,
  TIP_LEVELS,
} from "~/lib/tips";

import { Button } from "../../button";
import { SelectField } from "../../select-field";
import { UnsentNotice } from "../unsent-notice";
import { getRowFetcherKey } from "./use-row-answers";
import { useSyncedSelectors } from "./use-synced-selectors";
import { useSubmittedRowFocus } from "./use-tip-row-focus";

type Intent = "save" | "publish";

const ERROR_KEYS: Readonly<Record<TipRowError, MessageKey>> = {
  publishNeedsTitle: TIP_FIELD_ERROR_KEYS.publishNeedsTitle,
  publishNeedsFundamental: TIP_FIELD_ERROR_KEYS.publishNeedsFundamental,
  publishNeedsLevel: TIP_FIELD_ERROR_KEYS.publishNeedsLevel,
  videoMissing: TIP_FIELD_ERROR_KEYS.videoMissing,
  videoProcessing: TIP_FIELD_ERROR_KEYS.videoProcessing,
  videoFailed: TIP_FIELD_ERROR_KEYS.videoFailed,
  videoGone: TIP_FIELD_ERROR_KEYS.videoGone,
  videoUnavailable: TIP_FIELD_ERROR_KEYS.videoUnavailable,
  malformed: "panel.tips.editor.error.malformed",
  changed: "panel.tips.editor.error.changed",
  needsEditor: "panel.tips.classify.error.needsEditor",
};

function Selectors({
  fundamental,
  level,
}: {
  readonly fundamental: string;
  readonly level: string;
}): ReactElement {
  const translate = useTranslate();
  const unclassified = {
    value: "",
    label: translate("panel.tips.unclassified"),
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <SelectField
        zone="light"
        name="fundamental"
        label={translate("panel.tips.field.fundamental")}
        defaultValue={fundamental}
        options={[
          unclassified,
          ...TIP_FUNDAMENTALS.map((value) => ({
            value,
            label: translate(TIP_FUNDAMENTAL_NAME_KEYS[value]),
          })),
        ]}
      />
      <SelectField
        zone="light"
        name="level"
        label={translate("panel.tips.field.level")}
        defaultValue={level}
        options={[
          unclassified,
          ...TIP_LEVELS.map((value) => ({
            value,
            label: translate(TIP_LEVEL_NAME_KEYS[value]),
          })),
        ]}
      />
    </div>
  );
}

function Missing({
  missing,
}: {
  readonly missing: readonly TipPublishRequirement[];
}): ReactElement | null {
  const translate = useTranslate();
  if (missing.length === 0) return null;
  const items = missing
    .map((name) => translate(TIP_REQUIREMENT_KEYS[name]))
    .join(", ");
  return (
    <p className="m-0 text-[14px] leading-[1.5] text-ink-subtle">
      {translate("panel.tips.classify.missing", { items })}
    </p>
  );
}

function Rejection({
  errors,
}: {
  readonly errors: readonly TipRowError[];
}): ReactElement {
  const translate = useTranslate();
  return (
    <div
      role="alert"
      className="text-[14px] leading-[1.5] font-bold text-brand-red-deep"
    >
      {errors.map((error) => (
        <p key={error} className="m-0 flex items-start gap-2">
          <span aria-hidden="true">⚠</span>
          {translate(ERROR_KEYS[error])}
        </p>
      ))}
    </div>
  );
}

const SAVED_KEYS: Partial<Record<TipListOutcome["status"], MessageKey>> = {
  saved: "panel.siteTexts.saved",
  unchanged: "panel.siteTexts.unchanged",
};

// La región existe siempre: así un lector de pantalla anuncia lo que llega.
function SavedNotice({
  status,
}: {
  readonly status: TipListOutcome["status"] | undefined;
}): ReactElement {
  const translate = useTranslate();
  const key = status === undefined ? undefined : SAVED_KEYS[status];
  return (
    <div role="status">
      {key === undefined ? null : (
        <p className="m-0 inline-flex items-center gap-2 rounded-pill bg-brand-lime px-4 py-2 text-[15px] font-bold text-brand-night">
          <span aria-hidden="true">✓</span>
          {translate(key)}
        </p>
      )}
    </div>
  );
}

interface ButtonsProps {
  readonly title: string;
  readonly canPublish: boolean;
  readonly publishPath: string;
  /** El envío en curso, si hay uno. */
  readonly sending: Intent | null;
  readonly onChoose: (intent: Intent) => void;
}

function Buttons({
  title,
  canPublish,
  publishPath,
  sending,
  onChoose,
}: ButtonsProps): ReactElement {
  const translate = useTranslate();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Va primero: es el que responde a la tecla Enter. */}
      <span data-intent="save">
        <Button
          type="submit"
          variant="secondary"
          zone="light"
          aria-label={translate("panel.tips.classify.saveLabel", { title })}
          onClick={() => onChoose("save")}
          submittingLabel={
            sending === "save" ? translate("panel.siteTexts.saving") : undefined
          }
        >
          {translate("panel.tips.classify.save")}
        </Button>
      </span>
      {canPublish ? (
        <span data-intent="publish">
          <Button
            type="submit"
            zone="light"
            formAction={publishPath}
            aria-label={translate("panel.tips.classify.publishLabel", {
              title,
            })}
            onClick={() => onChoose("publish")}
            submittingLabel={
              sending === "publish"
                ? translate("panel.tips.editor.publishing")
                : undefined
            }
          >
            {translate("panel.tips.editor.publish")}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

export interface TipClassifyFormProps {
  readonly row: TipRowView & Required<Pick<TipRowView, "classify">>;
  /** La respuesta de un envío sin JavaScript, si fue de esta fila. */
  readonly initialOutcome?: TipListOutcome;
  /** Avisa que se envió desde aquí, para que la lista escuche la respuesta:
   * la fila puede salir antes de que llegue. */
  readonly onSend: (tipId: string) => void;
}

/** El formulario de un borrador en la lista: fundamento, nivel, "Guardar" y,
 * si no le falta nada, "Publicar". */
export function TipClassifyForm({
  row,
  initialOutcome,
  onSend,
}: TipClassifyFormProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const { search } = useLocation();
  const fetcher = usePanelFetcher<TipListOutcome>(
    initialOutcome,
    getRowFetcherKey(row.id),
  );
  const [intent, setIntent] = useState<Intent>("save");
  // Los filtros viajan en la dirección: sin JavaScript, la lista vuelve igual
  // y el ancla la deja en esta fila.
  const pathOf = (page: "adminTipClassify" | "adminTipListPublish"): string =>
    `${getPanelPath(page, language, { tipId: row.id })}${search}#tip-${row.id}`;
  const answer = fetcher.outcome;
  // Mientras envía no se muestra el resultado anterior, así se vuelve a
  // anunciar el nuevo aunque diga lo mismo.
  const outcome = fetcher.isSending || fetcher.isUnsent ? undefined : answer;
  const rowRef = useSubmittedRowFocus(outcome, intent);
  const chosen = answer?.status === "invalid" ? answer.choices : undefined;
  const title = row.title ?? translate("panel.tips.untitled");
  const stored = {
    fundamental: row.fundamental ?? "",
    level: row.level ?? "",
  };
  // Lo elegido en un envío que no se aceptó o no llegó se queda como está.
  useSyncedSelectors(rowRef, {
    ...stored,
    isKept: fetcher.isUnsent || chosen !== undefined,
  });

  return (
    <div ref={rowRef}>
      <fetcher.Form
        method="post"
        action={pathOf("adminTipClassify")}
        // Un envío nuevo cancelaría el que está en curso, que podría no
        // llegar a guardarse.
        onSubmit={(event) => {
          if (fetcher.isSending) event.preventDefault();
          else onSend(row.id);
        }}
      >
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className="sr-only">
            {translate("panel.tips.classify.legend", { title })}
          </legend>
          <Selectors {...(chosen ?? stored)} />
          <Missing missing={row.classify.missing} />
          {fetcher.isUnsent ? <UnsentNotice /> : null}
          {outcome?.status === "invalid" ? (
            <Rejection errors={outcome.errors} />
          ) : null}
          <Buttons
            title={title}
            canPublish={row.classify.missing.length === 0}
            publishPath={pathOf("adminTipListPublish")}
            sending={fetcher.isSending ? intent : null}
            // Mientras envía, el otro botón no cambia lo que se está
            // haciendo.
            onChoose={(next) => {
              if (!fetcher.isSending) setIntent(next);
            }}
          />
          <SavedNotice status={outcome?.status} />
        </fieldset>
      </fetcher.Form>
    </div>
  );
}
