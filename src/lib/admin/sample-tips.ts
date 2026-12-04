import type { Language } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import {
  buildSampleImport,
  SAMPLE_IMPORT_STATES,
  type SampleImport,
} from "./sample-tip-import";
import {
  buildSampleEditor,
  SAMPLE_EDITOR_STATES,
  type SampleEditor,
} from "./sample-tip-editor";
import { buildSampleDrafts, SAMPLE_DRAFT_STATES } from "./sample-tip-drafts";
import type {
  TipCreateOutcome,
  TipListOutcome,
  TipListQuery,
  TipListView,
  TipRowView,
} from "./tips";

// Los datos de muestra de los tips del panel (/dev/tips-panel), para capturar cada
// estado en Playwright sin sesión ni base. Son fijos.

export const SAMPLE_TIPS_STATES = [
  "lista",
  "vacia",
  "sin-resultados",
  ...SAMPLE_DRAFT_STATES,
  "nuevo",
  "errores",
  ...SAMPLE_EDITOR_STATES,
  ...SAMPLE_IMPORT_STATES,
] as const;

export type SampleTipsState = (typeof SAMPLE_TIPS_STATES)[number];

export type SampleTips =
  | {
      readonly screen: "list";
      readonly view: TipListView;
      /** Cómo terminó un envío desde una fila. */
      readonly outcome?: TipListOutcome;
    }
  | { readonly screen: "new"; readonly outcome?: TipCreateOutcome }
  | SampleEditor
  | SampleImport;

// Una imagen del propio sitio: la muestra no depende de Bunny.
const SAMPLE_THUMBNAIL = "/brand/mark.png";
const LONG_TITLE =
  "Recepción con desplazamiento lateral para llegar a tiempo a un saque flotado que cae corto delante de la línea de ataque";

type SampleRow = Omit<TipRowView, "date"> & {
  readonly dates: Readonly<Record<Language, string>>;
};

const ROWS: readonly SampleRow[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Recepción con desplazamiento lateral",
    thumbnailUrl: SAMPLE_THUMBNAIL,
    fundamental: "reception",
    level: "intermediate",
    state: "scheduled",
    isMissingEnglish: false,
    dateKind: "scheduled",
    dateTime: "2026-12-05T15:00:00Z",
    dates: { es: "5/12/26, 10:00 a. m.", en: "12/5/26, 10:00 AM" },
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    title: LONG_TITLE,
    thumbnailUrl: null,
    fundamental: null,
    level: null,
    state: "draft",
    isMissingEnglish: true,
    dateKind: "created",
    dateTime: "2026-11-27T15:00:00Z",
    dates: { es: "27/11/26", en: "11/27/26" },
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    title: "Saque flotado",
    thumbnailUrl: SAMPLE_THUMBNAIL,
    fundamental: "serve",
    level: null,
    state: "published",
    isMissingEnglish: true,
    dateKind: "published",
    dateTime: "2026-11-20T15:00:00Z",
    dates: { es: "20/11/26", en: "11/20/26" },
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    title: "Bloqueo en parejas",
    thumbnailUrl: SAMPLE_THUMBNAIL,
    fundamental: "block",
    level: "advanced",
    state: "retired",
    isMissingEnglish: false,
    dateKind: "published",
    dateTime: "2026-11-02T15:00:00Z",
    dates: { es: "2/11/26", en: "11/2/26" },
  },
];

const NO_FILTERS: TipListQuery = {
  search: "",
  state: null,
  fundamental: null,
  page: 1,
};
// Dos páginas, para que la muestra enseñe la paginación.
const SAMPLE_TOTAL = 54;

function buildList(
  language: Language,
  rows: readonly SampleRow[],
  query: TipListQuery = NO_FILTERS,
): SampleTips {
  const hasRows = rows.length > 0;
  const nextHref = `${getPanelPath("adminTips", language)}?pagina=2`;
  return {
    screen: "list",
    view: {
      query,
      rows: rows.map(({ dates, ...row }) => ({
        ...row,
        date: dates[language],
      })),
      total: hasRows ? SAMPLE_TOTAL : 0,
      page: 1,
      pageCount: hasRows ? 2 : 1,
      previousHref: null,
      nextHref: hasRows ? nextHref : null,
    },
  };
}

export function buildSampleTips(
  state: SampleTipsState,
  language: Language,
): SampleTips {
  switch (state) {
    case "lista":
      return buildList(language, ROWS);
    case "vacia":
      return buildList(language, []);
    case "sin-resultados":
      return buildList(language, [], {
        ...NO_FILTERS,
        search: "zzz",
        state: "retired",
      });
    case "borradores":
    case "borradores-guardado":
    case "borradores-rechazo":
    case "borradores-publicado":
      return { screen: "list", ...buildSampleDrafts(state, language) };
    case "nuevo":
      return { screen: "new" };
    case "errores":
      return {
        screen: "new",
        outcome: { status: "invalid", title: LONG_TITLE, error: "tooLong" },
      };
    case "borrador":
    case "editor-errores":
    case "publicado":
    case "programado":
      return buildSampleEditor(state, language);
    case "importar":
    case "importar-vacio":
    case "importar-error":
    case "importar-hecho":
    case "importar-sin-elegir":
    case "importar-filtrado":
    case "importar-sin-resultados":
      return buildSampleImport(state, language);
  }
}
