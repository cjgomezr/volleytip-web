import { z } from "zod";

import { normalizeText } from "../admin/site-texts";
import type { TipImportVideoView, TipImportView } from "../admin/tip-import";
import { buildTipListSearch, parseTipListQuery } from "../admin/tips";
import type { BunnyVideo } from "../bunny/stream";
import { formatDuration } from "../i18n/format";
import { getRequestLanguage, type Language } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { readBunnyLibrary } from "./bunny-library.server";
import { describeVideo } from "./tip-video.server";

// La pantalla "Importar de Bunny": los videos que todavía no son un tip.

const IMPORT_PAGE_SIZE = 50;

const importedSchema = z.array(z.string());

export async function readImportedIds(
  client: TypedSupabaseClient,
): Promise<ReadonlySet<string>> {
  const { data, error } = await client.rpc("list_imported_video_ids");
  const ids = importedSchema.safeParse(data);
  if (error !== null || !ids.success) {
    throw new Error(
      `No se pudieron leer los videos que ya son tips: ${error?.message ?? "llegaron mal formados"}`,
      { cause: error ?? ids.error },
    );
  }
  return new Set(ids.data);
}

function buildVideoView(video: BunnyVideo): TipImportVideoView {
  const { durationSeconds, orientation, thumbnailUrl } = describeVideo(video);
  const title = normalizeText(video.title);
  return {
    id: video.id,
    title: title === "" ? null : title,
    duration: durationSeconds === null ? null : formatDuration(durationSeconds),
    orientation,
    status: video.status,
    thumbnailUrl,
  };
}

function buildPageHref(language: Language, page: number): string {
  const search = buildTipListSearch({
    search: "",
    state: null,
    fundamental: null,
    page,
  });
  return `${getPanelPath("adminTipImport", language)}${search}`;
}

interface PageOptions {
  readonly page: number;
  readonly language: Language;
}

function buildPage(
  pending: readonly BunnyVideo[],
  { page: asked, language }: PageOptions,
): TipImportView {
  const pageCount = Math.max(1, Math.ceil(pending.length / IMPORT_PAGE_SIZE));
  // Después de importar, la página pedida puede haber desaparecido.
  const page = Math.min(asked, pageCount);
  const first = (page - 1) * IMPORT_PAGE_SIZE;
  return {
    status: "ready",
    videos: pending.slice(first, first + IMPORT_PAGE_SIZE).map(buildVideoView),
    total: pending.length,
    readyCount: pending.filter(({ status }) => status === "ready").length,
    page,
    pageCount,
    previousHref: page > 1 ? buildPageHref(language, page - 1) : null,
    nextHref: page < pageCount ? buildPageHref(language, page + 1) : null,
  };
}

/** Una página de los videos pendientes, según la dirección. */
export async function readTipImport(
  client: TypedSupabaseClient,
  request: Request,
): Promise<TipImportView> {
  const [library, imported] = await Promise.all([
    readBunnyLibrary(),
    readImportedIds(client),
  ]);
  if (library === null) return { status: "unavailable" };
  const pending = library.filter(({ id }) => !imported.has(id));
  const { page } = parseTipListQuery(new URL(request.url).searchParams);
  return buildPage(pending, { page, language: getRequestLanguage(request) });
}
