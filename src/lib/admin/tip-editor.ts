import type { VideoStatus } from "../bunny/stream";
import type { MessageKey } from "../i18n/translate";
import type {
  TipFundamental,
  TipLevel,
  TipOrientation,
  TipPromo,
} from "../tips";
import type { PanelTipState } from "./tips";
import { MAX_TIP_TITLE_LENGTH } from "./tips";

// Lo que comparten el servidor y la pantalla del editor de un tip (FR-060).

const MAX_ACHIEVEMENT_LENGTH = 200;
const MAX_KEY_LENGTH = 120;
const MAX_PARAGRAPH_LENGTH = 600;

/** Los campos de cada idioma, en el orden del formulario. */
export const TIP_TEXT_PARTS = [
  "title",
  "achievement",
  "key1",
  "key2",
  "key3",
  "commonError",
  "practice",
] as const;

export type TipTextPart = (typeof TIP_TEXT_PARTS)[number];

/** En caracteres. */
export const TIP_TEXT_LIMITS: Readonly<Record<TipTextPart, number>> = {
  title: MAX_TIP_TITLE_LENGTH,
  achievement: MAX_ACHIEVEMENT_LENGTH,
  key1: MAX_KEY_LENGTH,
  key2: MAX_KEY_LENGTH,
  key3: MAX_KEY_LENGTH,
  commonError: MAX_PARAGRAPH_LENGTH,
  practice: MAX_PARAGRAPH_LENGTH,
};

/** Los campos que no van por idioma. */
export const TIP_FIELDS = [
  "fundamental",
  "level",
  "tiktokUrl",
  "promo",
  "slug",
  "publishAt",
] as const;

export type TipField = (typeof TIP_FIELDS)[number];

export const MAX_TIKTOK_URL_LENGTH = 500;
export const MAX_TIP_SLUG_LENGTH = 120;

/** El campo del video en los errores: no es una entrada del formulario. */
export const TIP_VIDEO_FIELD = "video";

/** El nombre del campo de un texto en un idioma: `title.es`. */
export function tipTextField(part: TipTextPart, language: string): string {
  return `${part}.${language}`;
}

/** El botón de destacar envía este campo con `true` o `false`. */
export const FEATURED_FIELD = "featured";

export type TipFieldError =
  | "required"
  | "tooLong"
  | "titleRequired"
  | "publishNeedsTitle"
  | "publishNeedsFundamental"
  | "publishNeedsLevel"
  | "invalidTiktok"
  | "invalidDate"
  | "invalidSlug"
  | "slugTaken"
  | "slugLocked"
  | "videoMissing"
  | "videoProcessing"
  | "videoFailed"
  | "videoGone"
  | "videoUnavailable";

/** El texto de cada error sin variables. El de `tooLong` lleva el límite. */
export const TIP_FIELD_ERROR_KEYS = {
  required: "panel.tips.editor.error.required",
  titleRequired: "panel.tips.editor.error.titleRequired",
  publishNeedsTitle: "panel.tips.editor.error.publishNeedsTitle",
  publishNeedsFundamental: "panel.tips.editor.error.publishNeedsFundamental",
  publishNeedsLevel: "panel.tips.editor.error.publishNeedsLevel",
  invalidTiktok: "panel.tips.editor.error.invalidTiktok",
  invalidDate: "panel.tips.editor.error.invalidDate",
  invalidSlug: "panel.tips.editor.error.invalidSlug",
  slugTaken: "panel.tips.editor.error.slugTaken",
  slugLocked: "panel.tips.editor.error.slugLocked",
  videoMissing: "panel.tips.editor.error.videoMissing",
  videoProcessing: "panel.tips.editor.error.videoProcessing",
  videoFailed: "panel.tips.editor.error.videoFailed",
  videoGone: "panel.tips.editor.error.videoGone",
  videoUnavailable: "panel.tips.editor.error.videoUnavailable",
} as const satisfies Record<Exclude<TipFieldError, "tooLong">, MessageKey>;

/** La etiqueta de cada campo de un idioma. */
export const TIP_TEXT_LABEL_KEYS = {
  title: "panel.tips.editor.title",
  achievement: "panel.tips.editor.achievement",
  key1: "panel.tips.editor.key1",
  key2: "panel.tips.editor.key2",
  key3: "panel.tips.editor.key3",
  commonError: "panel.tips.editor.commonError",
  practice: "panel.tips.editor.practice",
} as const satisfies Record<TipTextPart, MessageKey>;

/** Cómo se llama cada estado de un video. */
export const TIP_VIDEO_STATUS_KEYS = {
  ready: "panel.tips.editor.video.ready",
  processing: "panel.tips.editor.video.processing",
  failed: "panel.tips.editor.video.failed",
  none: "panel.tips.editor.video.none",
  gone: "panel.tips.editor.video.gone",
  unavailable: "panel.tips.editor.video.unavailable",
} as const satisfies Record<
  VideoStatus | Exclude<TipVideoView["kind"], "found">,
  MessageKey
>;

export const TIP_ORIENTATION_NAME_KEYS = {
  vertical: "panel.tips.editor.video.vertical",
  horizontal: "panel.tips.editor.video.horizontal",
} as const satisfies Record<TipOrientation, MessageKey>;

/** Lo que está mal en el envío como un todo: llegó incompleto, o el tip
 * cambió mientras se guardaba. */
export type TipFormError = "malformed" | "changed";

export const TIP_FORM_ERROR_KEYS: Readonly<Record<TipFormError, MessageKey>> = {
  malformed: "panel.tips.editor.error.malformed",
  changed: "panel.tips.editor.error.changed",
};

export type TipSaveOutcome =
  | { readonly status: "saved" | "unchanged" | "published" | "scheduled" }
  | {
      readonly status: "invalid";
      /** Lo que se envió, por nombre de campo, para volver a pintarlo. */
      readonly values: Readonly<Record<string, string>>;
      readonly fieldErrors: Readonly<Record<string, TipFieldError>>;
      readonly formError: TipFormError | null;
    };

/** Cómo terminaron los botones de retirar y destacar. */
export interface TipStatusOutcome {
  readonly status:
    "retired" | "featured" | "unfeatured" | "unchanged" | "refused";
}

export type TipEditorOutcome = TipSaveOutcome | TipStatusOutcome;

export interface TipVideoDetails {
  /** Nulo: todavía no se sabe. */
  readonly durationSeconds: number | null;
  readonly orientation: TipOrientation | null;
  readonly thumbnailUrl: string | null;
}

/** El video del tip según Bunny al abrir el editor. `gone`: Bunny dice que ya
 * no existe. `unavailable`: Bunny no respondió y se muestra lo guardado. */
export type TipVideoView =
  | { readonly kind: "none" }
  | { readonly kind: "gone" }
  | { readonly kind: "unavailable"; readonly details: TipVideoDetails }
  | {
      readonly kind: "found";
      readonly status: VideoStatus;
      readonly details: TipVideoDetails;
    };

/** Los textos de un idioma como van en sus campos. Vacío: no lo tiene. */
export type TipTexts = Readonly<Record<TipTextPart, string>>;

export interface TipEditorLanguage {
  readonly code: string;
  readonly name: string;
  readonly isDefault: boolean;
  /** Tiene textos guardados. */
  readonly isTranslated: boolean;
}

export interface TipEditorView {
  readonly tipId: string;
  readonly state: PanelTipState;
  readonly isFeatured: boolean;
  /** Ya salió alguna vez: su dirección no cambia. */
  readonly isSlugLocked: boolean;
  readonly slug: string;
  readonly fundamental: TipFundamental | null;
  readonly level: TipLevel | null;
  readonly tiktokUrl: string;
  readonly promo: TipPromo | null;
  /** El valor del campo de fecha, en la hora de Colombia, o vacío. */
  readonly publishAt: string;
  /** Cuándo sale un programado, para leerlo. */
  readonly scheduledFor: { dateTime: string; text: string } | null;
  /** Los idiomas activos. */
  readonly languages: readonly TipEditorLanguage[];
  readonly texts: Readonly<Record<string, TipTexts>>;
  readonly video: TipVideoView;
}
