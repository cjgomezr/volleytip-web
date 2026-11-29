import type { Language } from "../i18n/languages";
import type { TipEditorView, TipSaveOutcome, TipTexts } from "./tip-editor";

// Los datos de muestra del editor de un tip (/dev/tips-panel). Son fijos.

export const SAMPLE_EDITOR_STATES = [
  "borrador",
  "editor-errores",
  "publicado",
  "programado",
] as const;

export type SampleEditorState = (typeof SAMPLE_EDITOR_STATES)[number];

export interface SampleEditor {
  readonly screen: "editor";
  readonly view: TipEditorView;
  readonly outcome?: TipSaveOutcome;
}

const NO_TEXTS: TipTexts = {
  title: "",
  achievement: "",
  key1: "",
  key2: "",
  key3: "",
  commonError: "",
  practice: "",
};

const SPANISH: TipTexts = {
  title: "Saque flotado",
  achievement: "Tu saque cae sin girar y cambia de dirección",
  key1: "Lanza el balón bajo y delante",
  key2: "Golpea con la mano firme",
  key3: "Frena el brazo al contacto",
  commonError: "Lanzar el balón muy alto y golpearlo bajando.",
  practice: "Diez saques contra la pared buscando que el balón no gire.",
};

const TIP_IDS: Readonly<Record<SampleEditorState, string>> = {
  borrador: "22222222-2222-4222-8222-222222222222",
  "editor-errores": "66666666-6666-4666-8666-666666666666",
  publicado: "33333333-3333-4333-8333-333333333333",
  programado: "11111111-1111-4111-8111-111111111111",
};

const SCHEDULED_DATE = "2099-03-01T15:00:00Z";
const SCHEDULED_TEXTS: Readonly<Record<Language, string>> = {
  es: "1 de marzo de 2099, 10:00 a. m.",
  en: "March 1, 2099 at 10:00 AM",
};

// Los nombres vienen de la tabla de idiomas, cada uno en el suyo.
function buildLanguages(hasSpanish: boolean): TipEditorView["languages"] {
  return [
    {
      code: "es",
      name: "Español",
      isDefault: true,
      isTranslated: hasSpanish,
    },
    {
      code: "en",
      name: "English",
      isDefault: false,
      isTranslated: false,
    },
  ];
}

function buildDraft(): TipEditorView {
  return {
    tipId: TIP_IDS.borrador,
    state: "draft",
    isFeatured: false,
    isSlugLocked: false,
    slug: "saque-flotado",
    fundamental: null,
    level: null,
    tiktokUrl: "",
    promo: null,
    publishAt: "",
    scheduledFor: null,
    languages: buildLanguages(true),
    texts: { es: { ...NO_TEXTS, title: SPANISH.title }, en: NO_TEXTS },
    video: {
      kind: "found",
      status: "processing",
      details: {
        durationSeconds: null,
        orientation: null,
        thumbnailUrl: null,
      },
    },
  };
}

function buildPublished(): TipEditorView {
  return {
    ...buildDraft(),
    tipId: TIP_IDS.publicado,
    state: "published",
    isFeatured: true,
    isSlugLocked: true,
    fundamental: "serve",
    level: "intermediate",
    tiktokUrl: "https://www.tiktok.com/@volleytip/video/7301234567890",
    promo: "app",
    publishAt: "2026-11-20T10:00",
    texts: { es: SPANISH, en: NO_TEXTS },
    video: {
      kind: "found",
      status: "ready",
      details: {
        durationSeconds: 47,
        orientation: "vertical",
        // Una imagen del propio sitio: la muestra no depende de Bunny.
        thumbnailUrl: "/brand/mark.png",
      },
    },
  };
}

// Lo que se intentó publicar sin título, sin clasificar y con el video a
// medias, con un enlace que no es de TikTok.
const REJECTION: TipSaveOutcome = {
  status: "invalid",
  values: {
    "title.es": "",
    "achievement.es": "Tu saque cae sin girar",
    tiktokUrl: "https://youtube.com/watch?v=1",
    slug: "saque-flotado",
  },
  fieldErrors: {
    "title.es": "publishNeedsTitle",
    fundamental: "publishNeedsFundamental",
    level: "publishNeedsLevel",
    tiktokUrl: "invalidTiktok",
    video: "videoProcessing",
  },
  formError: null,
};

function buildView(
  state: SampleEditorState,
  language: Language,
): TipEditorView {
  switch (state) {
    case "borrador":
      return buildDraft();
    case "editor-errores":
      return {
        ...buildDraft(),
        tipId: TIP_IDS["editor-errores"],
        slug: "saque-flotado-2",
      };
    case "publicado":
      return buildPublished();
    case "programado":
      return {
        ...buildPublished(),
        tipId: TIP_IDS.programado,
        slug: "saque-flotado-programado",
        state: "scheduled",
        isFeatured: false,
        isSlugLocked: false,
        publishAt: "2099-03-01T10:00",
        scheduledFor: {
          dateTime: SCHEDULED_DATE,
          text: SCHEDULED_TEXTS[language],
        },
      };
  }
}

export function buildSampleEditor(
  state: SampleEditorState,
  language: Language,
): SampleEditor {
  return {
    screen: "editor",
    view: buildView(state, language),
    outcome: state === "editor-errores" ? REJECTION : undefined,
  };
}
