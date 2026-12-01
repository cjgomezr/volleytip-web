import { randomUUID } from "node:crypto";

import { vi } from "vitest";

import {
  stubSupabase,
  type FakeSupabase,
  type FakeSupabaseOptions,
} from "./fake-supabase";

/** Una fila de las que devuelve `search_panel_tips`. */
export interface FakePanelTipRow {
  readonly id: string;
  readonly slug: string;
  readonly title_es: string | null;
  readonly has_english: boolean;
  readonly thumbnail_url: string | null;
  readonly fundamental: string | null;
  readonly level: string | null;
  readonly state: string;
  readonly published_at: string | null;
  readonly listed_at: string;
}

/** La fila que lee el editor, con sus traducciones. */
export interface FakeStoredTip {
  readonly id: string;
  readonly slug: string;
  readonly status: "draft" | "published" | "retired";
  readonly published_at: string | null;
  readonly first_published_at: string | null;
  readonly fundamental: string | null;
  readonly level: string | null;
  readonly tiktok_url: string | null;
  readonly promo: { readonly type: string } | null;
  readonly is_featured: boolean;
  readonly bunny_video_id: string | null;
  readonly orientation: string | null;
  readonly duration_seconds: number | null;
  readonly thumbnail_url: string | null;
  readonly tip_translations: readonly FakeTipTranslation[];
}

export interface FakeTipTranslation {
  readonly locale: string;
  readonly title: string;
  readonly achievement: string | null;
  readonly keys: readonly string[];
  readonly common_error: string | null;
  readonly practice: string | null;
}

/** Cómo rechaza la base un guardado. */
export interface FakeDatabaseError {
  readonly code: string;
  readonly message: string;
}

export interface FakeTipsOptions extends FakeSupabaseOptions {
  /** El tip que existe para el editor. */
  readonly stored?: FakeStoredTip;
  readonly saveError?: FakeDatabaseError;
  /** El que dice la base que estaba destacado. */
  readonly previousFeaturedId?: string | null;
  /** Las filas que cumplen la consulta, ya en el orden de la base. */
  readonly tips?: readonly FakePanelTipRow[];
  /** Cuántas dice la base que hay. Por defecto, las de `tips`. */
  readonly total?: number;
  /** Los videos de Bunny que ya son un tip. */
  readonly importedVideoIds?: readonly string[];
  /** Estado con que fallan las funciones de los tips. */
  readonly tipsFailureStatus?: number;
}

export interface FakeTipsCall {
  readonly name: string;
  /** El método: contar es `HEAD`. */
  readonly method: string;
  /** Los argumentos de la función, vengan en el cuerpo o en la dirección. */
  readonly args: Readonly<Record<string, unknown>>;
  /** La búsqueda de la dirección: orden y rango. */
  readonly query: URLSearchParams;
}

export interface FakeTipsApi extends FakeSupabase {
  readonly tipCalls: FakeTipsCall[];
  readonly tipWrites: FakeTipWrite[];
}

export const FAKE_CREATED_TIP_ID = "44444444-4444-4444-8444-444444444444";

const RPC_PREFIX = "/rest/v1/rpc/";
const TIP_FUNCTIONS = [
  "search_panel_tips",
  "create_tip",
  "save_tip",
  "set_featured_tip",
  "classify_draft_tip",
  "list_imported_video_ids",
  "import_tips",
];
const TABLE_PATH = "/rest/v1/tips";
const LANGUAGES_PATH = "/rest/v1/languages";
const LANGUAGES = [
  { code: "es", name: "Español", is_default: true, is_active: true },
  { code: "en", name: "English", is_default: false, is_active: true },
  { code: "pt", name: "Português", is_default: false, is_active: false },
];

/** Una escritura directa en la tabla `tips`. */
export interface FakeTipWrite {
  readonly values: Readonly<Record<string, unknown>>;
  readonly query: URLSearchParams;
}

async function readArgs(
  request: Request,
  url: URL,
): Promise<Record<string, unknown>> {
  if (request.method !== "POST") return Object.fromEntries(url.searchParams);
  return (await request.json()) as Record<string, unknown>;
}

type SaveArgs = Readonly<Record<string, unknown>>;

function readState(status: string, publishedAt: unknown): string {
  const isFuture =
    typeof publishedAt === "string" && Date.parse(publishedAt) > Date.now();
  return status === "published" && isFuture ? "scheduled" : status;
}

function toTranslations(
  rows: readonly FakeTipTranslation[],
): Record<string, Omit<FakeTipTranslation, "locale">> {
  return Object.fromEntries(rows.map(({ locale, ...text }) => [locale, text]));
}

function buildSaveAnswer(
  stored: FakeStoredTip,
  args: SaveArgs,
): { before: unknown; after: unknown } {
  const status = args.p_publish ? "published" : stored.status;
  const publishedAt =
    args.p_published_at ??
    (stored.status === "published"
      ? stored.published_at
      : args.p_publish
        ? new Date().toISOString()
        : null);
  const removed = (args.p_removed_locales ?? []) as string[];
  const written = (args.p_translations ?? []) as FakeTipTranslation[];
  const kept = stored.tip_translations.filter(
    ({ locale }) =>
      !removed.includes(locale) &&
      !written.some((row) => row.locale === locale),
  );
  return {
    before: {
      slug: stored.slug,
      state: readState(stored.status, stored.published_at),
      published_at: stored.published_at,
      fundamental: stored.fundamental,
      level: stored.level,
      tiktok_url: stored.tiktok_url,
      promo: stored.promo,
      translations: toTranslations(stored.tip_translations),
    },
    after: {
      slug: args.p_slug,
      state: readState(status, publishedAt),
      published_at: publishedAt,
      fundamental: args.p_fundamental ?? null,
      level: args.p_level ?? null,
      tiktok_url: args.p_tiktok_url ?? null,
      promo: args.p_promo ?? null,
      translations: toTranslations([...kept, ...written]),
    },
  };
}

// Lo justo de `import_tips`: un video, un tip. La regla de verdad se prueba en
// `src/db/tips-import.integration.test.ts`.
function importVideos(
  imported: Set<string>,
  args: Readonly<Record<string, unknown>>,
): { created: unknown[]; existing: string[] } {
  const videos = args.p_videos as readonly { bunny_video_id: string }[];
  const created: { id: string; bunny_video_id: string }[] = [];
  const existing: string[] = [];
  for (const { bunny_video_id: videoId } of videos) {
    if (imported.has(videoId)) {
      existing.push(videoId);
    } else {
      imported.add(videoId);
      created.push({ id: randomUUID(), bunny_video_id: videoId });
    }
  }
  return { created, existing };
}

/** Las funciones de los tips del panel, de mentira, encima de `stubSupabase`.
 * No filtra: lo que la base hace de verdad se prueba en
 * `src/db/panel-tips.integration.test.ts`. */
export function stubTipsApi({
  tips = [],
  total = tips.length,
  tipsFailureStatus,
  stored,
  saveError,
  previousFeaturedId = null,
  importedVideoIds = [],
  ...options
}: FakeTipsOptions = {}): FakeTipsApi {
  const supabase = stubSupabase(options);
  const fallback = globalThis.fetch;
  const tipCalls: FakeTipsCall[] = [];
  const tipWrites: FakeTipWrite[] = [];
  const imported = new Set(importedVideoIds);

  // Lo justo de `classify_draft_tip`: de un borrador, lo mismo que
  // `save_tip` sin tocar nada más. Lo que escribe de verdad se prueba en
  // `src/db/tip-classify.integration.test.ts`.
  function answerClassify({ args }: FakeTipsCall): Response {
    if (saveError) return Response.json(saveError, { status: 400 });
    if (stored === undefined) {
      return Response.json({ code: "P0002" }, { status: 400 });
    }
    if (stored.status !== "draft") return Response.json(null);
    return Response.json(
      buildSaveAnswer(stored, {
        p_publish: args.p_publish,
        p_slug: stored.slug,
        p_published_at: stored.published_at,
        p_fundamental: args.p_fundamental,
        p_level: args.p_level,
        p_tiktok_url: stored.tiktok_url,
        p_promo: stored.promo,
      }),
    );
  }

  function matches(url: URL): FakeStoredTip[] {
    // La lista de borradores pide el video de varios tips a la vez.
    const ids = url.searchParams.get("id") ?? "";
    if (ids.startsWith("in.")) {
      return stored !== undefined && ids.includes(stored.id) ? [stored] : [];
    }
    const wanted: Readonly<Record<string, unknown>> = { ...stored };
    const isMatch = [...url.searchParams]
      .filter(([, value]) => value.startsWith("eq."))
      .every(([key, value]) => String(wanted[key]) === value.slice(3));
    return stored !== undefined && isMatch ? [stored] : [];
  }

  async function answerTable(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (tipsFailureStatus) {
      return Response.json({ message: "falló" }, { status: tipsFailureStatus });
    }
    if (request.method === "PATCH") {
      tipWrites.push({
        values: (await request.json()) as Record<string, unknown>,
        query: url.searchParams,
      });
    }
    return Response.json(matches(url));
  }

  // Lo justo de `save_tip`: devuelve el antes y el después. Lo que escribe de
  // verdad se prueba en `src/db/tip-editor.integration.test.ts`.
  function answerSave({ args }: FakeTipsCall): Response {
    if (saveError) return Response.json(saveError, { status: 400 });
    if (stored === undefined) {
      return Response.json({ code: "P0002" }, { status: 400 });
    }
    return Response.json(buildSaveAnswer(stored, args));
  }

  function answerFunction(call: FakeTipsCall): Response {
    switch (call.name) {
      case "search_panel_tips":
        return answerSearch(call);
      case "list_imported_video_ids":
        return Response.json([...imported]);
      case "import_tips":
        return Response.json(importVideos(imported, call.args));
      case "save_tip":
        return answerSave(call);
      case "classify_draft_tip":
        return answerClassify(call);
      case "set_featured_tip":
        return saveError
          ? Response.json(saveError, { status: 400 })
          : Response.json(previousFeaturedId);
      default:
        return Response.json({
          id: FAKE_CREATED_TIP_ID,
          slug: call.args.p_slug,
        });
    }
  }

  function answerSearch({ method, args }: FakeTipsCall): Response {
    if (method === "HEAD") {
      return new Response(null, {
        headers: { "Content-Range": `*/${total}` },
      });
    }
    const id = args.p_tip_id;
    return Response.json(
      id === undefined ? tips : tips.filter((tip) => tip.id === id),
    );
  }

  async function answer(request: Request, name: string): Promise<Response> {
    const url = new URL(request.url);
    const call = {
      name,
      method: request.method,
      args: await readArgs(request, url),
      query: url.searchParams,
    };
    tipCalls.push(call);
    if (tipsFailureStatus) {
      return Response.json({ message: "falló" }, { status: tipsFailureStatus });
    }
    return answerFunction(call);
  }

  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      const name = pathname.startsWith(RPC_PREFIX)
        ? pathname.slice(RPC_PREFIX.length)
        : "";
      if (pathname === TABLE_PATH) return answerTable(request);
      if (pathname === LANGUAGES_PATH) {
        return Promise.resolve(Response.json(LANGUAGES));
      }
      return TIP_FUNCTIONS.includes(name)
        ? answer(request, name)
        : fallback(request);
    },
  );
  return Object.assign(supabase, { tipCalls, tipWrites });
}
