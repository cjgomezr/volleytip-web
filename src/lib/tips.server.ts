import { z } from "zod";

import type { Database } from "./database.types";
import { DEFAULT_LANGUAGE, type Language } from "./i18n/languages";
import { createAnonSupabaseClient } from "./supabase/anon-client.server";
import type { TypedSupabaseClient } from "./supabase/typed-client";
import {
  TIP_FUNDAMENTALS,
  TIP_LEVELS,
  TIP_ORIENTATIONS,
  TIP_PROMOS,
  type TipFundamental,
  type TipLevel,
  type TipOrientation,
  type TipPromo,
} from "./tips";
import { cleanTipQuery } from "./tips-query";
import {
  resolveTranslatedFields,
  type ResolvedFields,
} from "./translation-fallback";

export const TIPS_PAGE_SIZE = 20;

// El tope de filas que la API devuelve en una consulta.
const MAX_PAGE_SIZE = 1000;
// Mucho más allá de cualquier catálogo. Un comienzo mayor se recorta aquí
// porque la base rechaza los números que no le caben.
const MAX_OFFSET = 1_000_000;
// El mismo tope y la misma forma que exige la base (`tips_slug_check`): un
// slug que no los cumple no es de ningún tip, y uno enorme no cabe en una
// consulta.
const MAX_SLUG_LENGTH = 500;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Código con que la API rechaza un rango que empieza después de la última fila.
const RANGE_NOT_SATISFIABLE = "PGRST103";

export interface TipText {
  readonly title: string;
  readonly achievement: string | null;
  readonly keys: readonly string[];
  readonly commonError: string | null;
  readonly practice: string | null;
}

/** Un tip público listo para pintar, con el idioma del que salió cada texto
 * (el pedido o el español de respaldo) para el atributo `lang`. */
export interface Tip {
  readonly id: string;
  readonly slug: string;
  readonly bunnyVideoId: string;
  readonly orientation: TipOrientation;
  readonly durationSeconds: number;
  readonly thumbnailUrl: string;
  readonly fundamental: TipFundamental;
  readonly level: TipLevel;
  readonly tiktokUrl: string | null;
  /** Nulo si el tip no tiene promoción configurada. */
  readonly promo: TipPromo | null;
  readonly isFeatured: boolean;
  readonly publishedAt: string;
  readonly text: TipText;
  readonly textLanguages: ResolvedFields<TipText>["languages"];
}

export interface TipPage {
  readonly tips: readonly Tip[];
  /** Cuántos tips cumplen los filtros y la búsqueda, en todas las páginas. */
  readonly total: number;
}

export interface TipReadingOptions {
  /** Existe para las pruebas. */
  readonly client?: TypedSupabaseClient;
}

export interface TipFilters {
  /** Se busca como texto en el título, la frase de logro y las claves. */
  readonly query?: string;
  readonly fundamental?: TipFundamental;
  readonly level?: TipLevel;
}

export interface ListPublishedTipsOptions
  extends TipFilters, TipReadingOptions {
  readonly offset?: number;
  readonly limit?: number;
}

type SearchArguments =
  Database["public"]["Functions"]["search_public_tips"]["Args"];

const translationSchema = z
  .object({
    title: z.string(),
    achievement: z.string().nullable(),
    keys: z.array(z.string()),
    common_error: z.string().nullable(),
    practice: z.string().nullable(),
  })
  .transform(({ common_error: commonError, ...text }): TipText => {
    return { ...text, commonError };
  });

// Los tipos generados dan por nulas todas las columnas de una vista. La base
// garantiza que un publicado las tiene; aquí se comprueba.
const tipRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  bunny_video_id: z.string(),
  orientation: z.enum(TIP_ORIENTATIONS),
  duration_seconds: z.number(),
  thumbnail_url: z.string(),
  fundamental: z.enum(TIP_FUNDAMENTALS),
  level: z.enum(TIP_LEVELS),
  tiktok_url: z.string().nullable(),
  promo: z.object({ type: z.enum(TIP_PROMOS) }).nullable(),
  is_featured: z.boolean(),
  published_at: z.string(),
  translations: z.record(z.string(), translationSchema),
});

type TipRow = z.infer<typeof tipRowSchema>;

function parseTipRow(row: { readonly slug: string | null }): TipRow {
  const parsed = tipRowSchema.safeParse(row);
  if (!parsed.success) {
    throw new Error(`El tip "${row.slug}" llegó incompleto de la base.`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/** Resuelve los textos campo por campo (FR-007). La vista ya deja fuera los
 * tips sin español, que no tienen respaldo. Si uno llegara, se omite y queda
 * en el registro. */
function toTip(row: TipRow, language: Language): Tip | null {
  if (row.translations[DEFAULT_LANGUAGE] === undefined) {
    console.error(`El tip "${row.slug}" no tiene textos en español.`);
    return null;
  }
  const { fields, languages } = resolveTranslatedFields<TipText>({
    requestedLanguage: language,
    translations: row.translations,
  });
  return {
    id: row.id,
    slug: row.slug,
    bunnyVideoId: row.bunny_video_id,
    orientation: row.orientation,
    durationSeconds: row.duration_seconds,
    thumbnailUrl: row.thumbnail_url,
    fundamental: row.fundamental,
    level: row.level,
    tiktokUrl: row.tiktok_url,
    promo: row.promo?.type ?? null,
    isFeatured: row.is_featured,
    publishedAt: row.published_at,
    text: fields,
    textLanguages: languages,
  };
}

interface WholeNumberRange {
  readonly min: number;
  readonly max: number;
  readonly fallback: number;
}

/** Lleva a un entero válido un número que puede venir de la dirección. */
function toWholeNumber(
  value: number,
  { min, max, fallback }: WholeNumberRange,
): number {
  if (Number.isNaN(value) || value < min) {
    return fallback;
  }
  return Math.min(Math.floor(value), max);
}

function searchArguments(
  language: Language,
  { query, fundamental, level }: TipFilters,
): SearchArguments {
  return {
    p_locale: language,
    // Una búsqueda sin recortar no cabe en la dirección con que se cuenta y la
    // lectura fallaría.
    p_query: query === undefined ? undefined : cleanTipQuery(query),
    p_fundamental: fundamental,
    p_level: level,
  };
}

function listingError(error: { readonly message: string } | null): Error {
  const reason = error?.message ?? "la base no dijo cuántos hay";
  return new Error(`No se pudieron leer los tips: ${reason}`, { cause: error });
}

async function countTips(
  client: TypedSupabaseClient,
  language: Language,
  filters: TipFilters,
): Promise<number> {
  const { count, error } = await client.rpc(
    "search_public_tips",
    searchArguments(language, filters),
    { count: "exact", head: true },
  );
  if (error !== null || count === null) {
    throw listingError(error);
  }
  return count;
}

/**
 * Una página de los tips publicados, del más reciente al más antiguo, con los
 * filtros y la búsqueda que lleguen. La búsqueda la resuelve la base sobre los
 * textos del idioma pedido. Si la base falla, lanza.
 */
export async function listPublishedTips(
  language: Language,
  {
    offset = 0,
    limit = TIPS_PAGE_SIZE,
    client = createAnonSupabaseClient(),
    ...filters
  }: ListPublishedTipsOptions = {},
): Promise<TipPage> {
  const first = toWholeNumber(offset, {
    min: 0,
    max: MAX_OFFSET,
    fallback: 0,
  });
  const size = toWholeNumber(limit, {
    min: 1,
    max: MAX_PAGE_SIZE,
    fallback: TIPS_PAGE_SIZE,
  });
  const { data, count, error } = await client
    .rpc("search_public_tips", searchArguments(language, filters), {
      count: "exact",
    })
    .order("published_at", { ascending: false })
    .order("id", { ascending: true })
    .range(first, first + size - 1);

  if (error?.code === RANGE_NOT_SATISFIABLE) {
    return { tips: [], total: await countTips(client, language, filters) };
  }
  if (error !== null || count === null) {
    throw listingError(error);
  }
  const tips = data
    .map((row) => toTip(parseTipRow(row), language))
    .filter((tip) => tip !== null);
  return { tips, total: count };
}

/** Cuántos tips publicados hay. Si la base falla, lanza. */
export async function countPublishedTips(
  language: Language,
  { client = createAnonSupabaseClient() }: TipReadingOptions = {},
): Promise<number> {
  return countTips(client, language, {});
}

/**
 * El tip destacado o, si no hay uno público, el más reciente. Nulo si no hay
 * ninguno publicado. Si la base falla, lanza.
 */
export async function readLatestTip(
  language: Language,
  { client = createAnonSupabaseClient() }: TipReadingOptions = {},
): Promise<Tip | null> {
  const { data, error } = await client
    .from("public_tips")
    .select("*")
    .order("is_featured", { ascending: false })
    .order("published_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error !== null) {
    throw new Error(`No se pudo leer el último tip: ${error.message}`, {
      cause: error,
    });
  }
  return data === null ? null : toTip(parseTipRow(data), language);
}

const overviewSchema = z.object({
  // La base no trae los fundamentos que van en cero.
  counts: z.partialRecord(z.enum(TIP_FUNDAMENTALS), z.number()),
  latest: tipRowSchema.nullable(),
});

export type TipCounts = Readonly<Record<TipFundamental, number>>;

export interface TipsOverview {
  /** El destacado o el más reciente. Nulo si no hay ninguno publicado. */
  readonly latest: Tip | null;
  /** Los publicados de cada fundamento. */
  readonly counts: TipCounts;
}

function toTipCounts(
  counted: Partial<Record<TipFundamental, number>>,
): TipCounts {
  const none: Record<TipFundamental, number> = {
    serve: 0,
    reception: 0,
    setting: 0,
    attack: 0,
    block: 0,
    defense: 0,
  };
  return { ...none, ...counted };
}

/**
 * El último video y cuántos publicados hay por fundamento, en una sola
 * consulta. Si la base falla, lanza.
 */
export async function readTipsOverview(
  language: Language,
  { client = createAnonSupabaseClient() }: TipReadingOptions = {},
): Promise<TipsOverview> {
  const { data, error } = await client.rpc("public_tips_overview");
  if (error !== null) {
    throw new Error(`No se pudo leer el resumen de tips: ${error.message}`, {
      cause: error,
    });
  }
  const { counts, latest } = overviewSchema.parse(data);
  return {
    latest: latest === null ? null : toTip(latest, language),
    counts: toTipCounts(counts),
  };
}

/**
 * Un tip publicado por su dirección, o nulo si no existe o no es público
 * (borrador, retirado o programado). Si la base falla, lanza.
 */
export async function readTipBySlug(
  language: Language,
  slug: string,
  { client = createAnonSupabaseClient() }: TipReadingOptions = {},
): Promise<Tip | null> {
  if (slug.length > MAX_SLUG_LENGTH || !SLUG_PATTERN.test(slug)) {
    return null;
  }
  const { data, error } = await client
    .from("public_tips")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error !== null) {
    throw new Error(`No se pudo leer el tip "${slug}": ${error.message}`, {
      cause: error,
    });
  }
  return data === null ? null : toTip(parseTipRow(data), language);
}

/** Dónde queda un tip dentro del recorrido de su fundamento, que va del más
 * antiguo al más reciente: el orden del listado, al revés. */
export interface TipNeighbours {
  /** Desde 1. */
  readonly position: number;
  /** Los publicados del fundamento, contando el tip. */
  readonly total: number;
  readonly previous: Tip | null;
  /** Los primeros que van después, en orden. */
  readonly following: readonly Tip[];
  /** Los primeros del recorrido. Solo se leen en el último, que no tiene
   * ninguno después. */
  readonly leading: readonly Tip[];
}

export interface TipNeighbourOptions extends TipReadingOptions {
  /** Cuántos tips traer como máximo, después o desde el comienzo. */
  readonly limit: number;
}

interface NeighbourQuery {
  readonly language: Language;
  readonly client: TypedSupabaseClient;
  readonly tip: Tip;
  readonly side: "before" | "after";
  readonly order: "oldestFirst" | "newestFirst";
  readonly limit: number;
}

// Con la misma fecha manda el `id`, al revés que en el listado. La fecha va
// entre comillas: sus puntos y sus dos puntos no son del filtro.
function sideFilter(
  { publishedAt, id }: Tip,
  side: "before" | "after",
): string {
  const [dateOperator, idOperator] =
    side === "before" ? ["lt", "gt"] : ["gt", "lt"];
  const date = `"${publishedAt}"`;
  return `published_at.${dateOperator}.${date},and(published_at.eq.${date},id.${idOperator}.${id})`;
}

/** Los publicados del fundamento que van antes o después de un tip, y cuántos
 * son en total. */
async function readSide({
  language,
  client,
  tip,
  side,
  order,
  limit,
}: NeighbourQuery): Promise<TipPage> {
  const isOldestFirst = order === "oldestFirst";
  const { data, count, error } = await client
    .from("public_tips")
    .select("*", { count: "exact" })
    .eq("fundamental", tip.fundamental)
    .or(sideFilter(tip, side))
    .order("published_at", { ascending: isOldestFirst })
    .order("id", { ascending: !isOldestFirst })
    .limit(limit);

  if (error !== null || count === null) {
    throw listingError(error);
  }
  const tips = data
    .map((row) => toTip(parseTipRow(row), language))
    .filter((found) => found !== null);
  return { tips, total: count };
}

/**
 * La posición de un tip publicado entre los de su fundamento, con el anterior
 * y los que siguen. Si la base falla, lanza.
 */
export async function readTipNeighbours(
  language: Language,
  tip: Tip,
  { limit, client = createAnonSupabaseClient() }: TipNeighbourOptions,
): Promise<TipNeighbours> {
  const shared = { language, client, tip };
  const [before, after] = await Promise.all([
    readSide({ ...shared, side: "before", order: "newestFirst", limit: 1 }),
    readSide({ ...shared, side: "after", order: "oldestFirst", limit }),
  ]);
  const isLast = after.total === 0 && before.total > 0;
  const leading = isLast
    ? await readSide({
        ...shared,
        side: "before",
        order: "oldestFirst",
        limit,
      })
    : null;
  return {
    position: before.total + 1,
    total: before.total + 1 + after.total,
    previous: before.tips[0] ?? null,
    following: after.tips,
    leading: leading?.tips ?? [],
  };
}
