import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type RefObject,
} from "react";
import { Form, Link } from "react-router";

import {
  TIP_VIDEO_FIELD,
  type TipEditorOutcome,
  type TipEditorView,
  type TipSaveOutcome,
} from "~/lib/admin/tip-editor";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import {
  usePanelFetcher,
  type PanelFetcher,
} from "~/lib/panel/use-panel-fetcher";
import { usePreloadSubmission } from "~/lib/panel/use-preload-submission";

import {
  CARD_STYLES,
  CARD_TITLE_STYLES,
  TEXT_LINK_STYLES,
} from "../messages/message-styles";
import { PanelHeading } from "../panel-heading";
import { TipDetailFields } from "./tip-detail-fields";
import { useErrorText, type TipRejection } from "./tip-field-values";
import { TipLanguageFields } from "./tip-language-fields";
import { TipSaveActions, type TipSaveIntent } from "./tip-save-actions";
import { TipStatusCard } from "./tip-status-card";
import { TipVideoCard } from "./tip-video-card";

/** Lo que de una respuesta toca al formulario. Sin JavaScript llega
 * cualquiera de las del editor. */
function pickSaveOutcome(
  outcome: TipEditorOutcome | undefined,
): TipSaveOutcome | undefined {
  switch (outcome?.status) {
    case "invalid":
      return outcome;
    case "saved":
    case "unchanged":
    case "published":
    case "scheduled":
      return { status: outcome.status };
    default:
      return undefined;
  }
}

// Tras un rechazo, el foco va a lo primero que hay que corregir.
function useFocusFirstError(
  rejected: TipRejection | undefined,
): RefObject<HTMLDivElement | null> {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rejected === undefined) return;
    const invalid = container.current?.querySelectorAll<HTMLElement>(
      '[aria-invalid="true"], [data-invalid="true"]',
    );
    Array.from(invalid ?? [])
      .find((element) => element.closest("[hidden]") === null)
      ?.focus();
  }, [rejected]);
  return container;
}

interface TipFormState {
  readonly fetcher: PanelFetcher<TipSaveOutcome>;
  readonly rejected: TipRejection | undefined;
  /** El envío en curso, si hay uno. */
  readonly sending: TipSaveIntent | null;
  readonly isEdited: boolean;
  /** Lo que llevaba el último envío, si hubo uno. */
  readonly submitted: FormData | null;
  readonly onInput: () => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

function useTipForm(
  initialOutcome: TipEditorOutcome | undefined,
  onSend: () => void,
): TipFormState {
  const fetcher = usePanelFetcher<TipSaveOutcome>(
    pickSaveOutcome(initialOutcome),
  );
  const [intent, setIntent] = useState<TipSaveIntent>("save");
  const [isEdited, setIsEdited] = useState(false);
  const [submitted, setSubmitted] = useState<FormData | null>(null);
  usePreloadSubmission("adminTipPublish");
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    // Un envío nuevo cancelaría el que está en curso.
    if (fetcher.isSending) {
      event.preventDefault();
      return;
    }
    const { submitter } = event.nativeEvent as SubmitEvent;
    setIntent(submitter?.hasAttribute("formaction") ? "publish" : "save");
    setIsEdited(false);
    setSubmitted(new FormData(event.currentTarget));
    onSend();
  }
  return {
    fetcher,
    onSubmit,
    onInput: () => setIsEdited(true),
    isEdited,
    submitted,
    sending: fetcher.isSending ? intent : null,
    rejected:
      fetcher.outcome?.status === "invalid" ? fetcher.outcome : undefined,
  };
}

type TipFormProps = TipEditorScreenProps & {
  /** Se usó otro botón después: lo que dijo el último guardado ya no vale. */
  readonly isSuperseded: boolean;
  readonly onSend: () => void;
};

function TipForm({
  initialOutcome,
  isSuperseded,
  onSend,
  ...view
}: TipFormProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const errorText = useErrorText();
  const form = useTipForm(initialOutcome, onSend);
  const { fetcher, rejected } = form;
  const container = useFocusFirstError(rejected);
  const { tipId } = view;
  const publishPath = getPanelPath("adminTipPublish", language, { tipId });
  return (
    <div ref={container}>
      <fetcher.Form
        method="post"
        action={getPanelPath("adminTip", language, { tipId })}
        noValidate
        onInput={form.onInput}
        onSubmit={form.onSubmit}
        className="flex flex-col gap-3"
      >
        <TipVideoCard
          video={view.video}
          error={errorText(rejected?.fieldErrors[TIP_VIDEO_FIELD])}
        />
        <div className={CARD_STYLES}>
          <h2 className={CARD_TITLE_STYLES}>
            {translate("panel.tips.editor.texts")}
          </h2>
          <TipLanguageFields
            {...view}
            rejected={rejected}
            submitted={form.submitted}
            isSending={form.sending !== null}
          />
        </div>
        <div className={CARD_STYLES}>
          <TipDetailFields {...view} rejected={rejected} />
        </div>
        <TipSaveActions
          state={view.state}
          publishPath={publishPath}
          sending={form.sending}
          outcome={isSuperseded ? undefined : fetcher.outcome}
          isEdited={form.isEdited}
          isUnsent={!isSuperseded && fetcher.isUnsent}
        />
      </fetcher.Form>
      {/* React Router solo descubre las rutas de los enlaces y de los
          formularios, no la de un botón con `formAction`. Sin esta, publicar
          sin conexión reemplazaría la pantalla. Nunca se envía. */}
      <Form method="post" action={publishPath} hidden />
    </div>
  );
}

export interface TipEditorScreenProps extends TipEditorView {
  /** La respuesta de un envío sin JavaScript. */
  readonly initialOutcome?: TipEditorOutcome;
}

/** El editor de un tip (FR-060). Va dentro de `PanelShell`. */
export function TipEditorScreen(props: TipEditorScreenProps): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  const title = props.texts.es?.title || null;
  // El editor tiene dos envíos aparte: solo habla el último que se usó.
  const [lastSent, setLastSent] = useState<"form" | "status" | null>(null);
  return (
    <div className="flex max-w-[900px] flex-col gap-3">
      <div>
        <PanelHeading
          title={title ?? translate("panel.tips.untitled")}
          isLongTitle
          // El título es el español.
          titleLanguage={title === null || language === "es" ? undefined : "es"}
        />
        <Link
          to={getPanelPath("adminTips", language)}
          className={`mt-2 ${TEXT_LINK_STYLES}`}
        >
          {translate("panel.tips.back")}
        </Link>
      </div>
      <TipStatusCard
        {...props}
        isSuperseded={lastSent === "form"}
        onSend={() => setLastSent("status")}
      />
      <TipForm
        {...props}
        isSuperseded={lastSent === "status"}
        onSend={() => setLastSent("form")}
      />
    </div>
  );
}
