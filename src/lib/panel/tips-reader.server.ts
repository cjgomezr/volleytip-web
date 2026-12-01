import { z } from "zod";

import {
  buildTipListSearch,
  PANEL_TIP_STATES,
  TIP_PUBLISH_REQUIREMENTS,
  type TipDateKind,
  type TipListQuery,
  type TipPublishRequirement,
  type TipListView,
  type TipRowView,
} from "../admin/tips";
import type { Database } from "../database.types";
import { formatDate } from "../i18n/format";
import type { Language } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { TIP_FUNDAMENTALS, TIP_LEVELS } from "../tips";
import { COUNT_ONLY, takeCount } from "./database-count.server";
import { findMissing } from "./tip-input.server";
import { hasReadyVideo } from "./tip-video.server";

// Los tips como los ve el panel: todos, con la sesión de un admin.

const PANEL_TIPS_PAGE_SIZE = 50;

type SearchArguments =
  Database["public"]["Functions"]["search_panel_tips"]["Args"];

// Los tipos generados dan por llenas las columnas de una función. Aquí se
// comprueba cuáles pueden faltar.
const tipRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title_es: z.string().nullable(),
  has_english: z.boolean(),
  thumbnail_url: z.string().nullable(),
  fundamental: z.enum(TIP_FUNDAMENTALS).nullable(),
  level: z.enum(TIP_LEVELS).nullable(),
  state: z.enum(PANEL_TIP_STATES),
  published_at: z.string().nullable(),
  listed_at: z.string(),
});

type PanelTipRow = z.infer<typeof tipRowSchema>;

function parseRow(row: { readonly slug: string }): PanelTipRow {
  const parsed = tipRowSchema.safeParse(row);
  if (!parsed.success) {
    throw new Error(`El tip "${row.slug}" llegó mal formado de la base.`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

function failReading(cause: unknown): never {
  const reason = (cause as { message?: string }).message ?? String(cause);
  throw new Error(`No se pudieron leer los tips: ${reason}`, { cause });
}

function searchArguments({
  search,
  state,
  fundamental,
}: TipListQuery): SearchArguments {
  return {
    p_query: search === "" ? undefined : search,
    p_state: state ?? undefined,
    p_fundamental: fundamental ?? undefined,
  };
}

function pickDateKind({ state, published_at }: PanelTipRow): TipDateKind {
  if (published_at === null) return "created";
  return state === "scheduled" ? "scheduled" : "published";
}

function buildRow(row: PanelTipRow, language: Language): TipRowView {
  const dateKind = pickDateKind(row);
  return {
    id: row.id,
    title: row.title_es,
    thumbnailUrl: row.thumbnail_url,
    fundamental: row.fundamental,
    level: row.level,
    state: row.state,
    isMissingEnglish: !row.has_english,
    dateKind,
    dateTime: row.listed_at,
    // De uno programado importa también a qué hora sale.
    date: formatDate(new Date(row.listed_at), language, {
      style: "short",
      withTime: dateKind === "scheduled",
    }),
  };
}

async function readRows(
  client: TypedSupabaseClient,
  query: TipListQuery,
  page: number,
): Promise<readonly PanelTipRow[]> {
  const first = (page - 1) * PANEL_TIPS_PAGE_SIZE;
  const { data, error } = await client
    .rpc("search_panel_tips", searchArguments(query))
    .order("listed_at", { ascending: false })
    // Dos tips del mismo instante no pueden cambiar de página.
    .order("id", { ascending: true })
    .range(first, first + PANEL_TIPS_PAGE_SIZE - 1);
  if (error !== null) failReading(error);
  return data.map(parseRow);
}

interface ListOptions {
  readonly query: TipListQuery;
  readonly language: Language;
}

/** Los tips de la página cuyo video ya quedó listo. */
async function readReadyVideoIds(
  client: TypedSupabaseClient,
  rows: readonly PanelTipRow[],
): Promise<ReadonlySet<string>> {
  if (rows.length === 0) return new Set();
  const { data, error } = await client
    .from("tips")
    .select("id, bunny_video_id, duration_seconds, thumbnail_url")
    .in(
      "id",
      rows.map(({ id }) => id),
    );
  if (error !== null) failReading(error);
  return new Set(data.filter(hasReadyVideo).map(({ id }) => id));
}

// Las reglas de título, fundamento y nivel son las del editor.
function listMissing(
  { title_es, fundamental, level }: PanelTipRow,
  hasVideo: boolean,
): readonly TipPublishRequirement[] {
  const translations =
    title_es === null ? [] : [{ locale: "es", title: title_es }];
  const errors = findMissing({ fundamental, level }, translations).map(
    ([, error]) => error,
  );
  const isMissing: Readonly<Record<TipPublishRequirement, boolean>> = {
    title: errors.includes("publishNeedsTitle"),
    fundamental: errors.includes("publishNeedsFundamental"),
    level: errors.includes("publishNeedsLevel"),
    video: !hasVideo,
  };
  return TIP_PUBLISH_REQUIREMENTS.filter((name) => isMissing[name]);
}

// La lista de borradores deja clasificar y publicar en cada fila.
async function buildRows(
  client: TypedSupabaseClient,
  rows: readonly PanelTipRow[],
  { query, language }: ListOptions,
): Promise<readonly TipRowView[]> {
  if (query.state !== "draft") {
    return rows.map((row) => buildRow(row, language));
  }
  const ready = await readReadyVideoIds(client, rows);
  return rows.map((row) => ({
    ...buildRow(row, language),
    classify: { missing: listMissing(row, ready.has(row.id)) },
  }));
}

/** Una página de la lista, con los filtros de la dirección. */
export async function readTipList(
  client: TypedSupabaseClient,
  { query, language }: ListOptions,
): Promise<TipListView> {
  const total = await takeCount(
    client.rpc("search_panel_tips", searchArguments(query), COUNT_ONLY),
  ).catch(failReading);
  const pageCount = Math.max(1, Math.ceil(total / PANEL_TIPS_PAGE_SIZE));
  // Pedir un rango más allá del final es un error de la API.
  const page = Math.min(query.page, pageCount);
  const rows = total === 0 ? [] : await readRows(client, query, page);
  const listPath = getPanelPath("adminTips", language);
  const hrefOf = (target: number): string =>
    `${listPath}${buildTipListSearch({ ...query, page: target })}`;
  return {
    query: { ...query, page },
    rows: await buildRows(client, rows, { query, language }),
    total,
    page,
    pageCount,
    previousHref: page > 1 ? hrefOf(page - 1) : null,
    nextHref: page < pageCount ? hrefOf(page + 1) : null,
  };
}
