import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type RefObject,
} from "react";

import {
  REPLY_BODY_FIELD,
  REPLY_FORM_ERROR_KEYS,
  REPLY_KEY_FIELD,
  REPLY_OUTCOME_KEYS,
  REPLY_SUBJECT_FIELD,
  type ReplyField,
  type ReplyFormView,
  type ReplyOutcome,
  type ReplyTemplateChoice,
} from "~/lib/admin/message-replies";
import {
  ATTACHMENTS_FIELD,
  findDeclaredProblems,
  MAX_ATTACHMENTS_MB,
} from "~/lib/admin/reply-attachments";
import {
  REPLY_BODY_MAX_LENGTH,
  REPLY_TEMPLATE_LIMITS,
} from "~/lib/admin/reply-templates";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { useIsHydrated } from "~/lib/use-is-hydrated";
import { usePanelFetcher } from "~/lib/panel/use-panel-fetcher";
import { usePreloadSubmission } from "~/lib/panel/use-preload-submission";

import { Button } from "../../button";
import { SelectField } from "../../select-field";
import { TextAreaField } from "../../text-area-field";
import { TextField } from "../../text-field";
import { UnsentNotice } from "../unsent-notice";
import { ReplyAttachmentsField } from "./reply-attachments-field";
import {
  followFileField,
  followReplyDraft,
  needsConfirmationToReplace,
  startReplyDraft,
  type FileField,
  type ReplyDraft,
} from "./reply-draft";

const BODY_ROWS = 9;
const TEMPLATE_FIELD = "template";

type Rejection = Extract<ReplyOutcome, { status: "invalid" }>;

type FieldElement = HTMLInputElement | HTMLTextAreaElement;

function useReplyDraft(
  proposedKey: string,
  outcome: ReplyOutcome | undefined,
): ReplyDraft {
  const [state, setState] = useState(() => ({
    outcome,
    draft: startReplyDraft(proposedKey, outcome),
  }));
  // Ajustar el estado al pintar: así los campos no se ven un instante viejos.
  if (outcome !== undefined && outcome !== state.outcome) {
    setState({ outcome, draft: followReplyDraft(state.draft, outcome) });
  }
  return state.draft;
}

function TemplatePicker({
  templates,
  formRef,
}: {
  readonly templates: readonly ReplyTemplateChoice[];
  readonly formRef: RefObject<HTMLFormElement | null>;
}): ReactElement {
  const translate = useTranslate();

  function fill(select: HTMLSelectElement): void {
    const template = templates.find(({ id }) => id === select.value);
    const fields = formRef.current?.elements;
    const subject = fields?.namedItem(REPLY_SUBJECT_FIELD) as FieldElement;
    const body = fields?.namedItem(REPLY_BODY_FIELD) as FieldElement;
    if (template === undefined) return;
    if (
      needsConfirmationToReplace(body.value) &&
      !window.confirm(translate("panel.messages.reply.confirmReplace"))
    ) {
      select.value = "";
      return;
    }
    subject.value = template.subject;
    body.value = template.body;
  }

  return (
    <SelectField
      onChange={fill}
      label={translate("panel.messages.reply.template")}
      name={TEMPLATE_FIELD}
      zone="light"
      options={[
        { value: "", label: translate("panel.messages.reply.noTemplate") },
        ...templates.map(({ id, name }) => ({ value: id, label: name })),
      ]}
    />
  );
}

function ReplyFields({
  proposedSubject,
  rejected,
}: {
  readonly proposedSubject: string;
  readonly rejected: Rejection | undefined;
}): ReactElement {
  const translate = useTranslate();
  const errorText = (field: ReplyField): string | undefined => {
    const error = rejected?.fieldErrors[field];
    if (error === undefined) return undefined;
    return error === "required"
      ? translate("panel.messages.reply.error.required")
      : translate("panel.messages.reply.error.tooLong", {
          max: REPLY_TEMPLATE_LIMITS[field],
        });
  };
  return (
    <>
      <TextField
        label={translate("panel.messages.reply.field.subject")}
        name={REPLY_SUBJECT_FIELD}
        zone="light"
        isRequired
        defaultValue={rejected?.values[REPLY_SUBJECT_FIELD] ?? proposedSubject}
        error={errorText("subject")}
      />
      <TextAreaField
        label={translate("panel.messages.reply.field.body")}
        name={REPLY_BODY_FIELD}
        zone="light"
        isRequired
        rows={BODY_ROWS}
        defaultValue={rejected?.values[REPLY_BODY_FIELD]}
        error={errorText("body")}
        hint={translate("panel.messages.reply.hint", {
          max: REPLY_BODY_MAX_LENGTH,
        })}
      />
    </>
  );
}

// La región existe siempre, para que un lector de pantalla anuncie el cambio.
function OutcomeNotice({
  outcome,
}: {
  readonly outcome: ReplyOutcome | undefined;
}): ReactElement {
  const translate = useTranslate();
  const formError =
    outcome?.status === "invalid" ? outcome.formError : undefined;
  return (
    <div role="status">
      {outcome === undefined || outcome.status === "invalid" ? null : (
        <p className="m-0 text-[15px] leading-[1.5] font-bold">
          {translate(REPLY_OUTCOME_KEYS[outcome.status])}
        </p>
      )}
      {formError ? (
        <p className="m-0 text-[15px] leading-[1.5] font-bold text-brand-red-deep">
          {formError === "tooLarge"
            ? translate("panel.messages.reply.error.tooLarge", {
                size: MAX_ATTACHMENTS_MB,
              })
            : translate(REPLY_FORM_ERROR_KEYS[formError])}
        </p>
      ) : null}
    </div>
  );
}

// Cuándo hay que volver a elegir los archivos: el campo se vacía.
function useFileField(
  isUnsent: boolean,
  outcome: ReplyOutcome | undefined,
): {
  readonly fieldKey: number;
  readonly areLost: boolean;
  /** Corta un envío con archivos que se sabe que no van a entrar. */
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
} {
  const [sentFiles, setSentFiles] = useState(0);
  const [field, setField] = useState<FileField>({
    key: 0,
    areLost: false,
    isUnsent,
    outcome,
  });
  // Ajustar el estado al pintar, como el borrador.
  if (field.isUnsent !== isUnsent || field.outcome !== outcome) {
    setField(followFileField(field, { isUnsent, outcome, sentFiles }));
  }
  return {
    fieldKey: field.key,
    areLost: field.areLost,
    onSubmit: (event) => {
      const input = event.currentTarget.elements.namedItem(
        ATTACHMENTS_FIELD,
      ) as HTMLInputElement;
      const files = [...(input.files ?? [])];
      if (findDeclaredProblems(files).length > 0) {
        event.preventDefault();
        input.focus();
        return;
      }
      setSentFiles(files.length);
    },
  };
}

export interface ReplyFormProps extends ReplyFormView {
  readonly messageId: string;
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: ReplyOutcome;
}

/** El formulario de respuesta. Funciona sin JavaScript, salvo las
 * plantillas, que solo se ofrecen cuando el selector puede llenar los
 * campos. */
export function ReplyForm({
  messageId,
  subject,
  templates,
  submissionKey,
  initialOutcome,
}: ReplyFormProps): ReactElement {
  const translate = useTranslate();
  const action = getPanelPath("adminMessageReply", useLanguage(), {
    messageId,
  });
  const fetcherKey = useId();
  const fetcher = usePanelFetcher<ReplyOutcome>(initialOutcome, fetcherKey);
  usePreloadSubmission("adminMessageReply");
  const { outcome } = fetcher;
  const draft = useReplyDraft(submissionKey, outcome);
  const rejected = outcome?.status === "invalid" ? outcome : undefined;
  const formRef = useRef<HTMLFormElement>(null);
  const isHydrated = useIsHydrated();
  const fileField = useFileField(fetcher.isUnsent, outcome);
  // El foco va al primer campo con error.
  useEffect(() => {
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [outcome]);
  return (
    <fetcher.Form
      ref={formRef}
      method="post"
      action={action}
      encType="multipart/form-data"
      onSubmit={fileField.onSubmit}
      noValidate
      className="mt-4 flex flex-col gap-4"
    >
      <input type="hidden" name={REPLY_KEY_FIELD} value={draft.submissionKey} />
      <div key={draft.fieldsKey} className="flex flex-col gap-4">
        {/* Ocupa su sitio desde el servidor, para no empujar la página al
            hidratar. Oculto, no se ve ni recibe el foco. */}
        <div className={isHydrated ? undefined : "invisible noscript:hidden"}>
          <TemplatePicker templates={templates} formRef={formRef} />
        </div>
        <ReplyFields proposedSubject={subject} rejected={rejected} />
        <ReplyAttachmentsField key={fileField.fieldKey} outcome={outcome} />
      </div>
      {fetcher.isUnsent ? <UnsentNotice /> : null}
      {fileField.areLost ? (
        <p role="alert" className="m-0 text-[15px] leading-[1.5] font-bold">
          {translate("panel.messages.reply.attachments.lost")}
        </p>
      ) : null}
      <OutcomeNotice outcome={fetcher.isSending ? undefined : outcome} />
      <div>
        <Button
          type="submit"
          zone="light"
          submittingLabel={
            fetcher.isSending
              ? translate("panel.messages.reply.sending")
              : undefined
          }
        >
          {translate("panel.messages.reply.send")}
        </Button>
      </div>
    </fetcher.Form>
  );
}
