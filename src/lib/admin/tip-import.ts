import type { VideoOrientation, VideoStatus } from "../bunny/stream";
import type { MessageKey } from "../i18n/translate";

// Lo que comparten el servidor y la pantalla "Importar de Bunny" (FR-017,
// AC-026).

/** El nombre de cada casilla: su valor es el id del video en Bunny. */
export const TIP_IMPORT_FIELD = "video";

/** El título en español de un borrador cuyo video no tiene uno en Bunny. */
export const PROVISIONAL_TITLE_KEY =
  "panel.tips.import.provisionalTitle" satisfies MessageKey;

/** El botón "Importar todos" envía este campo con este valor: el servidor
 * decide qué importar leyendo la librería. */
export const TIP_IMPORT_INTENT_FIELD = "intent";
export const TIP_IMPORT_ALL = "all";

export type PageSelection = "none" | "some" | "all";

/** Cómo se muestra la casilla "Elegir los de esta página". */
export function summarizePageSelection(
  pickedCount: number,
  pickableCount: number,
): PageSelection {
  if (pickedCount === 0) return "none";
  return pickedCount >= pickableCount ? "all" : "some";
}

export interface TipImportVideoView {
  readonly id: string;
  /** Nulo si en Bunny no tiene título. */
  readonly title: string | null;
  /** Como `1:05`. Nula mientras Bunny no la haya medido. */
  readonly duration: string | null;
  readonly orientation: VideoOrientation | null;
  /** Solo uno listo se puede elegir. */
  readonly status: VideoStatus;
  readonly thumbnailUrl: string | null;
}

/** Una página de los videos de la librería que todavía no son un tip. */
export interface TipImportList {
  readonly status: "ready";
  readonly videos: readonly TipImportVideoView[];
  /** En todas las páginas. */
  readonly total: number;
  /** De `total`, los que ya terminaron y se pueden importar. */
  readonly readyCount: number;
  /** Desde 1. */
  readonly page: number;
  readonly pageCount: number;
  readonly previousHref: string | null;
  readonly nextHref: string | null;
}

/** `unavailable`: Bunny no respondió. */
export type TipImportView = TipImportList | { readonly status: "unavailable" };

export type TipImportOutcome =
  | {
      readonly status: "imported";
      readonly createdCount: number;
      /** Los títulos de los elegidos que ya eran un tip. */
      readonly alreadyImported: readonly string[];
      /** Elegidos que Bunny ya no tiene listos. */
      readonly unavailableCount: number;
    }
  /** El envío no eligió ningún video. */
  | { readonly status: "empty" }
  | { readonly status: "bunnyDown" };

export type TipImportError = Exclude<TipImportOutcome["status"], "imported">;

export const TIP_IMPORT_ERROR_KEYS: Readonly<
  Record<TipImportError, MessageKey>
> = {
  empty: "panel.tips.import.error.empty",
  bunnyDown: "panel.tips.import.error.bunnyDown",
};
