import { useEffect, useRef, useState, type ReactElement } from "react";
import { Link } from "react-router";

import {
  MAX_TIP_TITLE_LENGTH,
  TIP_TITLE_FIELD,
  type TipCreateOutcome,
  type TipTitleError,
} from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { usePanelFetcher } from "~/lib/panel/use-panel-fetcher";

import { TextField } from "../../text-field";
import { SaveBar } from "../editor-section";
import { TEXT_LINK_STYLES } from "../messages/message-styles";
import { PanelHeading } from "../panel-heading";

function useTitleErrorText(
  error: TipTitleError | undefined,
): string | undefined {
  const translate = useTranslate();
  if (error === undefined) return undefined;
  return error === "required"
    ? translate("panel.tips.new.error.required")
    : translate("panel.tips.new.error.tooLong", { max: MAX_TIP_TITLE_LENGTH });
}

export interface TipNewScreenProps {
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: TipCreateOutcome;
}

/** "Nuevo tip": el título en español basta para crear el borrador. Va dentro
 * de `PanelShell`. */
export function TipNewScreen({
  initialOutcome,
}: TipNewScreenProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const fetcher = usePanelFetcher<TipCreateOutcome>(initialOutcome);
  const [isEdited, setIsEdited] = useState(false);
  const error = useTitleErrorText(fetcher.outcome?.error);
  const form = useRef<HTMLDivElement>(null);
  // Tras un rechazo, el foco vuelve al campo que hay que corregir.
  useEffect(() => {
    if (fetcher.outcome === undefined) return;
    form.current?.querySelector("input")?.focus();
  }, [fetcher.outcome]);
  return (
    <div className="max-w-[640px]">
      <PanelHeading title={translate("panel.tips.new")} />
      <Link
        to={getPanelPath("adminTips", language)}
        className={`mt-2 ${TEXT_LINK_STYLES}`}
      >
        {translate("panel.tips.back")}
      </Link>
      <div ref={form} className="mt-3 rounded-card bg-surface-light p-4 md:p-6">
        <p className="mt-0 mb-4 text-[14px] leading-[1.5] text-ink-subtle">
          {translate("panel.tips.new.intro")}
        </p>
        <fetcher.Form
          method="post"
          action={getPanelPath("adminTipNew", language)}
          noValidate
          onInput={() => setIsEdited(true)}
          onSubmit={(event) => {
            // Un segundo envío crearía otro borrador.
            if (fetcher.isSending) event.preventDefault();
            else setIsEdited(false);
          }}
        >
          <TextField
            zone="light"
            name={TIP_TITLE_FIELD}
            label={translate("panel.tips.new.title")}
            hint={translate("panel.tips.new.hint", {
              max: MAX_TIP_TITLE_LENGTH,
            })}
            error={error}
            defaultValue={initialOutcome?.title}
            isRequired
          />
          <SaveBar
            submitLabel={translate("panel.tips.new.submit")}
            isSaving={fetcher.isSending}
            isEdited={isEdited}
            status={fetcher.outcome?.status}
            isUnsent={fetcher.isUnsent}
          />
        </fetcher.Form>
      </div>
    </div>
  );
}
