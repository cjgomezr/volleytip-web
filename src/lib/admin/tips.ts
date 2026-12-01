import type { MessageKey } from "../i18n/translate";
import { TIP_FUNDAMENTALS, type TipFundamental, type TipLevel } from "../tips";
import type { TipFieldError, TipFormError } from "./tip-editor";

// Lo que comparten el servidor y las pantallas del módulo "Tips" del panel
// (FR-060): los filtros que viven en la dirección y lo que sus pantallas
// pintan.

/** Los estados como los ve el panel: un publicado con fecha futura está
 * programado. */
export const PANEL_TIP_STATES = [
  "draft",
  "published",
  "scheduled",
  "retired",
] as const;

export type PanelTipState = (typeof PANEL_TIP_STATES)[number];

export const TIP_STATE_LABEL_KEYS: Readonly<Record<PanelTipState, MessageKey>> =
  {
    draft: "panel.tips.state.draft",
    published: "panel.tips.state.published",
    scheduled: "panel.tips.state.scheduled",
    retired: "panel.tips.state.retired",
  };

/** De qué es la fecha que muestra la lista. */
export type TipDateKind = "created" | "published" | "scheduled";

export const TIP_DATE_LABEL_KEYS: Readonly<Record<TipDateKind, MessageKey>> = {
  created: "panel.tips.date.created",
  published: "panel.tips.date.published",
  scheduled: "panel.tips.date.scheduled",
};

// Los nombres de los parámetros son los mismos en los dos idiomas.
export const TIP_PARAMS = {
  state: "estado",
  fundamental: "fundamento",
  search: "buscar",
  page: "pagina",
} as const;

/** En caracteres (PRD de W4, sección 6). */
const MAX_TIP_SEARCH_LENGTH = 100;
export const MAX_TIP_TITLE_LENGTH = 120;
export const TIP_TITLE_FIELD = "title";

export interface TipListQuery {
  /** Parte del título en español. Vacía: no busca. */
  readonly search: string;
  /** Nulo: todos los estados. */
  readonly state: PanelTipState | null;
  /** Nulo: todos los fundamentos. */
  readonly fundamental: TipFundamental | null;
  /** Desde 1. */
  readonly page: number;
}

function readKnown<Value extends string>(
  value: string | null,
  known: readonly Value[],
): Value | null {
  return known.find((candidate) => candidate === value) ?? null;
}

// Un carácter de control no se escribe en un buscador, y el nulo ni siquiera
// cabe en la base. El recorte es por caracteres para no partir un emoji.
function cleanSearch(value: string): string {
  const text = value.replace(/\p{Cc}+/gu, " ").trim();
  return Array.from(text).slice(0, MAX_TIP_SEARCH_LENGTH).join("").trim();
}

function readPage(value: string | null): number {
  const page = /^\d+$/.test(value ?? "") ? Number(value) : 1;
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/** Los filtros de la dirección. Un valor que no se entiende se ignora. */
export function parseTipListQuery(params: URLSearchParams): TipListQuery {
  return {
    search: cleanSearch(params.get(TIP_PARAMS.search) ?? ""),
    state: readKnown(params.get(TIP_PARAMS.state), PANEL_TIP_STATES),
    fundamental: readKnown(
      params.get(TIP_PARAMS.fundamental),
      TIP_FUNDAMENTALS,
    ),
    page: readPage(params.get(TIP_PARAMS.page)),
  };
}

/** La búsqueda de la dirección (`?estado=draft&pagina=2`), o vacía. */
export function buildTipListSearch({
  search,
  state,
  fundamental,
  page,
}: TipListQuery): string {
  const entries = [
    [TIP_PARAMS.search, search],
    [TIP_PARAMS.state, state ?? ""],
    [TIP_PARAMS.fundamental, fundamental ?? ""],
    [TIP_PARAMS.page, page > 1 ? String(page) : ""],
  ].filter(([, value]) => value !== "");
  const text = new URLSearchParams(entries).toString();
  return text === "" ? "" : `?${text}`;
}

export function hasTipFilters({
  search,
  state,
  fundamental,
}: TipListQuery): boolean {
  return search !== "" || state !== null || fundamental !== null;
}

/** Lo que un tip necesita para publicarse, en el orden en que se nombra. */
export const TIP_PUBLISH_REQUIREMENTS = [
  "title",
  "fundamental",
  "level",
  "video",
] as const;

export type TipPublishRequirement = (typeof TIP_PUBLISH_REQUIREMENTS)[number];

export const TIP_REQUIREMENT_KEYS: Readonly<
  Record<TipPublishRequirement, MessageKey>
> = {
  title: "panel.tips.classify.missing.title",
  fundamental: "panel.tips.classify.missing.fundamental",
  level: "panel.tips.classify.missing.level",
  video: "panel.tips.classify.missing.video",
};

export interface TipRowView {
  readonly id: string;
  /** El título en español, o nulo si no lo tiene. */
  readonly title: string | null;
  readonly thumbnailUrl: string | null;
  /** Nulo: sin clasificar. */
  readonly fundamental: TipFundamental | null;
  /** Nulo: sin clasificar. */
  readonly level: TipLevel | null;
  readonly state: PanelTipState;
  /** En `/en/` saldrá en español. */
  readonly isMissingEnglish: boolean;
  readonly dateKind: TipDateKind;
  /** La fecha para `<time>`. */
  readonly dateTime: string;
  readonly date: string;
  /** Solo en la lista de borradores: la fila se clasifica ahí mismo. */
  readonly classify?: {
    /** Lo que le falta para publicarse. Vacío: ofrece "Publicar". */
    readonly missing: readonly TipPublishRequirement[];
  };
}

export interface TipListView {
  readonly query: TipListQuery;
  /** Del más reciente al más antiguo. */
  readonly rows: readonly TipRowView[];
  /** Cuántos tips cumplen los filtros, en todas las páginas. */
  readonly total: number;
  readonly page: number;
  readonly pageCount: number;
  readonly previousHref: string | null;
  readonly nextHref: string | null;
}

export type TipTitleError = "required" | "tooLong";

/** Cómo terminó un intento de crear que no se aceptó. Si sale bien,
 * redirige. */
export interface TipCreateOutcome {
  readonly status: "invalid";
  /** Lo que se escribió, para volver a pintarlo. */
  readonly title: string;
  readonly error: TipTitleError;
}

/** Lo que se eligió en los selectores de una fila. */
export interface TipClassifyChoices {
  readonly fundamental: string;
  readonly level: string;
}

/** Por qué no se aceptó un envío desde una fila. `needsEditor`: algo que la
 * lista no muestra y se corrige en el editor. */
export type TipRowError =
  | Extract<TipFieldError, `publishNeeds${string}` | `video${string}`>
  | TipFormError
  | "needsEditor";

/** Cómo terminó un botón de una fila. `notDraft`: otra persona ya lo
 * publicó o lo retiró. */
export type TipListOutcome = {
  readonly tipId: string;
  /** El título en español, o nulo si no lo tiene. */
  readonly title: string | null;
} & (
  | {
      readonly status:
        "saved" | "unchanged" | "published" | "scheduled" | "notDraft";
    }
  | {
      readonly status: "invalid";
      readonly errors: readonly TipRowError[];
      /** Lo que se envió, para volver a elegirlo. */
      readonly choices: TipClassifyChoices;
    }
);
