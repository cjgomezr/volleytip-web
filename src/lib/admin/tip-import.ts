import type { VideoOrientation, VideoStatus } from "../bunny/stream";
import type { MessageKey } from "../i18n/translate";
import { parseTipListQuery, TIP_PARAMS } from "./tips";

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

// La búsqueda y la página son las de la lista de tips: mismo nombre y mismas
// reglas.
export const TIP_IMPORT_PARAMS = {
  search: TIP_PARAMS.search,
  orientation: "orientacion",
  status: "estado",
  order: "orden",
  page: TIP_PARAMS.page,
} as const;

export const TIP_IMPORT_ORIENTATIONS = [
  "vertical",
  "horizontal",
] as const satisfies readonly VideoOrientation[];

export const TIP_IMPORT_STATUSES = [
  "ready",
  "processing",
  "failed",
] as const satisfies readonly VideoStatus[];

/** El primero es el orden inicial. */
export const TIP_IMPORT_ORDERS = ["newest", "oldest", "title"] as const;

export type TipImportOrder = (typeof TIP_IMPORT_ORDERS)[number];

export const TIP_IMPORT_ORDER_KEYS: Readonly<
  Record<TipImportOrder, MessageKey>
> = {
  newest: "panel.tips.import.order.newest",
  oldest: "panel.tips.import.order.oldest",
  title: "panel.tips.import.order.title",
};

const DEFAULT_ORDER: TipImportOrder = TIP_IMPORT_ORDERS[0];

export interface TipImportQuery {
  /** Parte del título en Bunny. Vacía: no busca. */
  readonly search: string;
  /** Nulo: las dos. */
  readonly orientation: VideoOrientation | null;
  /** Nulo: todos los estados. */
  readonly status: VideoStatus | null;
  readonly order: TipImportOrder;
  /** Desde 1. */
  readonly page: number;
}

function readKnown<Value extends string>(
  value: string | null,
  known: readonly Value[],
): Value | null {
  return known.find((candidate) => candidate === value) ?? null;
}

/** Lo que pide la dirección. Un valor que no se entiende se ignora. */
export function parseTipImportQuery(params: URLSearchParams): TipImportQuery {
  const { search, page } = parseTipListQuery(params);
  return {
    search,
    orientation: readKnown(
      params.get(TIP_IMPORT_PARAMS.orientation),
      TIP_IMPORT_ORIENTATIONS,
    ),
    status: readKnown(
      params.get(TIP_IMPORT_PARAMS.status),
      TIP_IMPORT_STATUSES,
    ),
    order:
      readKnown(params.get(TIP_IMPORT_PARAMS.order), TIP_IMPORT_ORDERS) ??
      DEFAULT_ORDER,
    page,
  };
}

/** Los parámetros que no son los de por defecto, por nombre. */
export function listTipImportParams({
  search,
  orientation,
  status,
  order,
  page,
}: TipImportQuery): [string, string][] {
  const entries: [string, string][] = [
    [TIP_IMPORT_PARAMS.search, search],
    [TIP_IMPORT_PARAMS.orientation, orientation ?? ""],
    [TIP_IMPORT_PARAMS.status, status ?? ""],
    [TIP_IMPORT_PARAMS.order, order === DEFAULT_ORDER ? "" : order],
    [TIP_IMPORT_PARAMS.page, page > 1 ? String(page) : ""],
  ];
  return entries.filter(([, value]) => value !== "");
}

/** La búsqueda de la dirección (`?estado=ready&pagina=2`), o vacía. */
export function buildTipImportSearch(query: TipImportQuery): string {
  const text = new URLSearchParams(listTipImportParams(query)).toString();
  return text === "" ? "" : `?${text}`;
}

/** El orden no cuenta: no deja ningún video por fuera. */
export function hasTipImportFilters({
  search,
  orientation,
  status,
}: TipImportQuery): boolean {
  return search !== "" || orientation !== null || status !== null;
}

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
  /** Cuándo se subió a Bunny. Nulo si no se sabe. */
  readonly uploaded: {
    /** La fecha para `<time>`. */
    readonly dateTime: string;
    readonly date: string;
  } | null;
}

/** Una página de los videos de la librería que todavía no son un tip. */
export interface TipImportList {
  readonly status: "ready";
  readonly query: TipImportQuery;
  readonly videos: readonly TipImportVideoView[];
  /** Todos los pendientes, con o sin filtros. */
  readonly total: number;
  /** Los pendientes que cumplen los filtros, en todas las páginas. */
  readonly matching: number;
  /** De `matching`, los que ya terminaron y se pueden importar. */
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
