import type { ReactElement } from "react";

import {
  TIP_FORM_ERROR_KEYS,
  type TipFormError,
  type TipSaveOutcome,
} from "~/lib/admin/tip-editor";
import type { PanelTipState } from "~/lib/admin/tips";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";

import { Button } from "../../button";
import { UnsentNotice } from "../unsent-notice";

export type TipSaveIntent = "save" | "publish";

type AcceptedStatus = Exclude<TipSaveOutcome["status"], "invalid">;

const NOTICE_KEYS = {
  saved: "panel.siteTexts.saved",
  unchanged: "panel.siteTexts.unchanged",
  published: "panel.tips.editor.notice.published",
  scheduled: "panel.tips.editor.notice.scheduled",
} as const satisfies Record<AcceptedStatus, MessageKey>;

function Rejected({
  formError,
}: {
  readonly formError: TipFormError | null;
}): ReactElement {
  const translate = useTranslate();
  return (
    <p
      role="alert"
      className="m-0 text-[15px] leading-[1.5] font-bold text-brand-red-deep"
    >
      {/* Un error del envío entero no marca ningún campo. */}
      {formError === null
        ? translate("panel.siteTexts.error.summary")
        : translate("panel.siteTexts.error.notSaved")}
      {formError === null ? null : (
        <span className="block">
          {translate(TIP_FORM_ERROR_KEYS[formError])}
        </span>
      )}
    </p>
  );
}

interface TipSaveActionsProps {
  readonly state: PanelTipState;
  /** La dirección a la que envía "Publicar". */
  readonly publishPath: string;
  /** El envío en curso, si hay uno. */
  readonly sending: TipSaveIntent | null;
  /** Cómo terminó el último; ausente si no hay o si ya no vale. */
  readonly outcome: TipSaveOutcome | undefined;
  /** Se cambió algo después del último envío: la confirmación ya no vale. */
  readonly isEdited: boolean;
  readonly isUnsent: boolean;
}

function SaveButtons({
  state,
  publishPath,
  sending,
}: Pick<
  TipSaveActionsProps,
  "state" | "publishPath" | "sending"
>): ReactElement {
  const translate = useTranslate();
  const isLive = state === "published" || state === "scheduled";

  return (
    <div className="flex flex-col items-start gap-3 min-[390px]:flex-row min-[390px]:flex-wrap min-[390px]:items-center">
      {/* Va primero: es el que responde a la tecla Enter. */}
      <Button
        type="submit"
        zone="light"
        variant={isLive ? "primary" : "secondary"}
        submittingLabel={
          sending === "save" ? translate("panel.siteTexts.saving") : undefined
        }
      >
        {translate(
          state === "draft"
            ? "panel.tips.editor.saveDraft"
            : "panel.tips.editor.saveChanges",
        )}
      </Button>
      {isLive ? null : (
        <Button
          type="submit"
          zone="light"
          formAction={publishPath}
          submittingLabel={
            sending === "publish"
              ? translate("panel.tips.editor.publishing")
              : undefined
          }
        >
          {translate("panel.tips.editor.publish")}
        </Button>
      )}
    </div>
  );
}

/** El pie del editor: sus botones y lo que pasó con el último envío. Mientras
 * envía no muestra el resultado anterior. */
export function TipSaveActions({
  outcome,
  isEdited,
  isUnsent,
  ...buttons
}: TipSaveActionsProps): ReactElement {
  const translate = useTranslate();
  const result = buttons.sending !== null || isUnsent ? undefined : outcome;
  return (
    <div className="flex flex-col items-start gap-3">
      {isUnsent ? <UnsentNotice /> : null}
      {result?.status === "invalid" ? (
        <Rejected formError={result.formError} />
      ) : null}
      <SaveButtons {...buttons} />
      {/* La región existe siempre: así se anuncia lo que llega. */}
      <div role="status">
        {isEdited ||
        result === undefined ||
        result.status === "invalid" ? null : (
          <p className="m-0 flex items-center gap-2 rounded-pill bg-brand-lime px-4 py-2 text-[15px] font-bold text-brand-night">
            <span aria-hidden="true">✓</span>
            {translate(NOTICE_KEYS[result.status])}
          </p>
        )}
      </div>
    </div>
  );
}
