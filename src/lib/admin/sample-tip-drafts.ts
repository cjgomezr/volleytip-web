import type { Language } from "../i18n/languages";
import type { TipListOutcome, TipListView, TipRowView } from "./tips";

// Los datos de muestra de la lista de borradores (/dev/tips-panel): una fila
// lista para publicar, otra sin clasificar y otra a la que le falta todo.

export const SAMPLE_DRAFT_STATES = [
  "borradores",
  "borradores-guardado",
  "borradores-rechazo",
  "borradores-publicado",
] as const;

export type SampleDraftState = (typeof SAMPLE_DRAFT_STATES)[number];

const READY_ID = "66666666-6666-4666-8666-666666666666";
const READY_TITLE = "Saque flotado";

type SampleDraft = Pick<
  TipRowView,
  "id" | "title" | "thumbnailUrl" | "fundamental" | "level" | "classify"
>;

const DRAFTS: readonly SampleDraft[] = [
  {
    id: READY_ID,
    title: READY_TITLE,
    thumbnailUrl: "/brand/mark.png",
    fundamental: "serve",
    level: "basic",
    classify: { missing: [] },
  },
  {
    id: "77777777-7777-4777-8777-777777777777",
    title:
      "Recepción con desplazamiento lateral para llegar a tiempo a un saque flotado que cae corto delante de la línea de ataque",
    thumbnailUrl: "/brand/mark.png",
    fundamental: null,
    level: null,
    classify: { missing: ["fundamental", "level"] },
  },
  {
    id: "88888888-8888-4888-8888-888888888888",
    title: null,
    thumbnailUrl: null,
    fundamental: null,
    level: null,
    classify: { missing: ["title", "fundamental", "level", "video"] },
  },
];

const DATES: Readonly<Record<Language, string>> = {
  es: "27/11/26",
  en: "11/27/26",
};

function buildOutcome(state: SampleDraftState): TipListOutcome | undefined {
  const ready = { tipId: READY_ID, title: READY_TITLE };
  switch (state) {
    case "borradores":
      return undefined;
    case "borradores-guardado":
      return { ...ready, status: "saved" };
    case "borradores-rechazo":
      return {
        ...ready,
        status: "invalid",
        errors: ["videoProcessing"],
        choices: { fundamental: "defense", level: "advanced" },
      };
    case "borradores-publicado":
      // Ya no está en la lista de borradores.
      return {
        tipId: "99999999-9999-4999-8999-999999999999",
        title: "Defensa en plancha",
        status: "published",
      };
  }
}

export function buildSampleDrafts(
  state: SampleDraftState,
  language: Language,
): { view: TipListView; outcome: TipListOutcome | undefined } {
  return {
    outcome: buildOutcome(state),
    view: {
      query: { search: "", state: "draft", fundamental: null, page: 1 },
      rows: DRAFTS.map((draft) => ({
        ...draft,
        state: "draft",
        isMissingEnglish: true,
        dateKind: "created",
        dateTime: "2026-11-27T15:00:00Z",
        date: DATES[language],
      })),
      total: DRAFTS.length,
      page: 1,
      pageCount: 1,
      previousHref: null,
      nextHref: null,
    },
  };
}
