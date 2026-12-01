import { useId, useState, type ReactElement } from "react";
import { Link, useFetcher } from "react-router";

import {
  REPLY_TEMPLATE_FORM_ERROR_KEYS,
  type ReplyTemplateEditorView,
  type ReplyTemplateSaveOutcome,
} from "~/lib/admin/reply-templates";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { usePanelFetcher } from "~/lib/panel/use-panel-fetcher";

import { SaveBar } from "../editor-section";
import { TEXT_LINK_STYLES } from "../messages/message-styles";
import { PanelHeading } from "../panel-heading";
import { ReplyTemplateFields } from "./reply-template-fields";
import { ReplyTemplateStatusBadge } from "./reply-template-status-badge";

export interface ReplyTemplateEditorScreenProps extends ReplyTemplateEditorView {
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: ReplyTemplateSaveOutcome;
}

/** El editor de una plantilla, nueva o existente. Va dentro de
 * `PanelShell`. */
export function ReplyTemplateEditorScreen({
  isActive,
  initialOutcome,
  ...view
}: ReplyTemplateEditorScreenProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const fetcherKey = useId();
  const fetcher = usePanelFetcher<ReplyTemplateSaveOutcome>(
    initialOutcome,
    fetcherKey,
  );
  // Los campos necesitan saber qué se envió.
  const { formData } = useFetcher({ key: fetcherKey });
  const { outcome } = fetcher;
  const rejected = outcome?.status === "invalid" ? outcome : undefined;
  const [isEdited, setIsEdited] = useState(false);
  const { templateId } = view;
  const isNew = templateId === null;
  const action = isNew
    ? getPanelPath("adminReplyTemplateNew", language)
    : getPanelPath("adminReplyTemplate", language, { templateId });
  return (
    <div className="max-w-[900px]">
      <PanelHeading
        title={translate(
          isNew
            ? "panel.replyTemplates.editor.newTitle"
            : "panel.replyTemplates.editor.editTitle",
        )}
      />
      <Link
        to={getPanelPath("adminReplyTemplates", language)}
        className={`mt-2 ${TEXT_LINK_STYLES}`}
      >
        {translate("panel.replyTemplates.editor.back")}
      </Link>
      <div className="mt-3 rounded-card bg-surface-light p-4 md:p-6">
        {isActive === null ? null : (
          <ReplyTemplateStatusBadge isActive={isActive} />
        )}
        <p className="mt-2 mb-0 text-[14px] leading-[1.5] text-ink-subtle">
          {translate(
            isNew
              ? "panel.replyTemplates.editor.newIntro"
              : "panel.replyTemplates.editor.editIntro",
          )}
        </p>
        <fetcher.Form
          method="post"
          action={action}
          noValidate
          onInput={() => setIsEdited(true)}
          onSubmit={() => setIsEdited(false)}
        >
          <ReplyTemplateFields
            {...view}
            rejected={rejected}
            submitted={formData}
          />
          <SaveBar
            submitLabel={translate(
              isNew
                ? "panel.replyTemplates.editor.create"
                : "panel.replyTemplates.editor.save",
            )}
            isSaving={fetcher.isSending}
            isEdited={isEdited}
            status={outcome?.status}
            isUnsent={fetcher.isUnsent}
            formError={
              rejected?.formError
                ? translate(REPLY_TEMPLATE_FORM_ERROR_KEYS[rejected.formError])
                : undefined
            }
          />
        </fetcher.Form>
      </div>
    </div>
  );
}
