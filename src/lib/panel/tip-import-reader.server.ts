import { z } from "zod";

import { normalizeText } from "../admin/site-texts";
import {
  buildTipImportSearch,
  parseTipImportQuery,
  type TipImportQuery,
  type TipImportVideoView,
  type TipImportView,
} from "../admin/tip-import";
import type { BunnyVideo } from "../bunny/stream";
import { formatDate, formatDuration } from "../i18n/format";
import { getRequestLanguage, type Language } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { readBunnyLibrary } from "./bunny-library.server";
import { selectVideos } from "./tip-import-selection.server";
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

function buildUploaded(
  uploadedAt: string | null,
  language: Language,
): TipImportVideoView["uploaded"] {
  if (uploadedAt === null) return null;
  return {
    dateTime: uploadedAt,
    date: formatDate(new Date(uploadedAt), language),
  };
}

function buildVideoView(
  video: BunnyVideo,
  language: Language,
): TipImportVideoView {
  const { durationSeconds, orientation, thumbnailUrl } = describeVideo(video);
  const title = normalizeText(video.title);
  return {
    id: video.id,
    title: title === "" ? null : title,
    duration: durationSeconds === null ? null : formatDuration(durationSeconds),
    orientation,
    status: video.status,
    thumbnailUrl,
    uploaded: buildUploaded(video.uploadedAt, language),
  };
}

interface PageOptions {
  readonly query: TipImportQuery;
  readonly language: Language;
}

function buildPage(
  pending: readonly BunnyVideo[],
  { query, language }: PageOptions,
): TipImportView {
  const matching = selectVideos(pending, query);
  const pageCount = Math.max(1, Math.ceil(matching.length / IMPORT_PAGE_SIZE));
  // Después de importar, la página pedida puede haber desaparecido.
  const page = Math.min(query.page, pageCount);
  const first = (page - 1) * IMPORT_PAGE_SIZE;
  const path = getPanelPath("adminTipImport", language);
  const buildHref = (target: number): string =>
    `${path}${buildTipImportSearch({ ...query, page: target })}`;
  return {
    status: "ready",
    query: { ...query, page },
    videos: matching
      .slice(first, first + IMPORT_PAGE_SIZE)
      .map((video) => buildVideoView(video, language)),
    total: pending.length,
    matching: matching.length,
    readyCount: matching.filter(({ status }) => status === "ready").length,
    page,
    pageCount,
    previousHref: page > 1 ? buildHref(page - 1) : null,
    nextHref: page < pageCount ? buildHref(page + 1) : null,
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
  const query = parseTipImportQuery(new URL(request.url).searchParams);
  return buildPage(pending, { query, language: getRequestLanguage(request) });
}
