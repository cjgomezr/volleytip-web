import { formatDate } from "../i18n/format";
import type { Language } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import {
  parseTipImportQuery,
  type TipImportList,
  type TipImportOutcome,
  type TipImportVideoView,
  type TipImportView,
} from "./tip-import";

// Los datos de muestra de "Importar de Bunny" (/dev/tips-panel). Son fijos.

export const SAMPLE_IMPORT_STATES = [
  "importar",
  "importar-vacio",
  "importar-error",
  "importar-hecho",
  "importar-sin-elegir",
  "importar-filtrado",
  "importar-sin-resultados",
] as const;

export type SampleImportState = (typeof SAMPLE_IMPORT_STATES)[number];

export interface SampleImport {
  readonly screen: "import";
  readonly view: TipImportView;
  readonly outcome?: TipImportOutcome;
}

// Una imagen del propio sitio: la muestra no depende de Bunny.
const SAMPLE_THUMBNAIL = "/brand/mark.png";

// El último no tiene fecha, como los videos a los que Bunny no se la da.
const UPLOAD_DAYS = ["2026-11-28", "2026-11-20", "2026-11-12"];

const VIDEOS: readonly Omit<TipImportVideoView, "uploaded">[] = [
  {
    id: "1a6f0c52-8d3e-4b7a-9c11-2f5e8a4d6b01",
    title: "Recepción con desplazamiento",
    duration: "0:47",
    orientation: "vertical",
    status: "ready",
    thumbnailUrl: SAMPLE_THUMBNAIL,
  },
  {
    id: "3c8b2e74-af50-4d9c-9e33-4b7a0c6f8d03",
    title:
      "Lectura del bloqueo en parejas contra un ataque rápido por el centro de la red cuando el pase llega muy pegado",
    duration: "2:08",
    orientation: "horizontal",
    status: "ready",
    thumbnailUrl: SAMPLE_THUMBNAIL,
  },
  {
    id: "4d9c3f85-b061-4ead-af44-5c8b1d709e04",
    title: "Colocación en suspensión",
    duration: null,
    orientation: null,
    status: "processing",
    thumbnailUrl: null,
  },
  {
    id: "5ead4096-c172-4fbe-b055-6d9c2e81af05",
    title: null,
    duration: null,
    orientation: null,
    status: "failed",
    thumbnailUrl: null,
  },
];

// Tres páginas, para que la muestra enseñe la paginación.
const SAMPLE_TOTAL = 105;
const SAMPLE_PAGE_COUNT = 3;
const SAMPLE_READY = 98;
const NO_FILTERS = parseTipImportQuery(new URLSearchParams());

function buildVideos(language: Language): readonly TipImportVideoView[] {
  return VIDEOS.map((video, index) => {
    const day = UPLOAD_DAYS[index];
    if (day === undefined) return { ...video, uploaded: null };
    const dateTime = `${day}T15:00:00.000Z`;
    const date = formatDate(new Date(dateTime), language);
    return { ...video, uploaded: { dateTime, date } };
  });
}

function buildList(
  language: Language,
  videos: readonly TipImportVideoView[],
): TipImportList {
  const hasVideos = videos.length > 0;
  const nextHref = `${getPanelPath("adminTipImport", language)}?pagina=2`;
  return {
    status: "ready",
    query: NO_FILTERS,
    videos,
    total: hasVideos ? SAMPLE_TOTAL : 0,
    matching: hasVideos ? SAMPLE_TOTAL : 0,
    readyCount: hasVideos ? SAMPLE_READY : 0,
    page: 1,
    pageCount: hasVideos ? SAMPLE_PAGE_COUNT : 1,
    previousHref: null,
    nextHref: hasVideos ? nextHref : null,
  };
}

/** Con una búsqueda y un filtro puestos. */
function buildFilteredList(
  list: TipImportList,
  search: string,
  videos: readonly TipImportVideoView[],
): TipImportList {
  return {
    ...list,
    query: { ...NO_FILTERS, search, status: "ready" },
    videos,
    matching: videos.length,
    readyCount: videos.length,
    pageCount: 1,
    nextHref: null,
  };
}

export function buildSampleImport(
  state: SampleImportState,
  language: Language,
): SampleImport {
  const list = buildList(language, buildVideos(language));
  switch (state) {
    case "importar":
      return { screen: "import", view: list };
    case "importar-vacio":
      return { screen: "import", view: buildList(language, []) };
    case "importar-error":
      return { screen: "import", view: { status: "unavailable" } };
    case "importar-hecho":
      return {
        screen: "import",
        view: list,
        outcome: {
          status: "imported",
          createdCount: 3,
          alreadyImported: ["Saque flotado"],
          unavailableCount: 1,
        },
      };
    case "importar-sin-elegir":
      return { screen: "import", view: list, outcome: { status: "empty" } };
    case "importar-filtrado":
      // Los dos listos de la muestra tienen "con" en el título.
      return {
        screen: "import",
        view: buildFilteredList(list, "con", list.videos.slice(0, 2)),
      };
    case "importar-sin-resultados":
      return { screen: "import", view: buildFilteredList(list, "zzz", []) };
  }
}
