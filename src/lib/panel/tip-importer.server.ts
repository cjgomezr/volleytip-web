import type { ActionFunctionArgs } from "react-router";
import { z } from "zod";

import { normalizeText } from "../admin/site-texts";
import {
  parseTipImportQuery,
  PROVISIONAL_TITLE_KEY,
  TIP_IMPORT_ALL,
  TIP_IMPORT_FIELD,
  TIP_IMPORT_INTENT_FIELD,
  type TipImportOutcome,
} from "../admin/tip-import";
import { MAX_TIP_TITLE_LENGTH } from "../admin/tips";
import type { BunnyVideo } from "../bunny/stream";
import { DEFAULT_LANGUAGE } from "../i18n/languages";
import { getTranslate } from "../i18n/messages.server";
import { isUuid } from "../is-uuid";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { buildTipSlug } from "../tip-slug";
import { readBunnyLibrary } from "./bunny-library.server";
import { reject, type SaveOutcome } from "./editor-input.server";
import { panelSessionContext } from "./panel-middleware.server";
import { readImportedIds } from "./tip-import-reader.server";
import { selectVideos } from "./tip-import-selection.server";
import { describeVideo } from "./tip-video.server";

// Importar videos de Bunny como borradores. La base escribe toda la tanda en
// una sola operación (`import_tips`), que es la que sabe cuáles ya eran un
// tip.

/** Con qué queda anotada la tanda en la bitácora: no es una fila. */
const AUDIT_KEY = "bunny_import";
/** Cuánto del id del video distingue un título provisional de otro. */
const PROVISIONAL_CODE_LENGTH = 8;

const answerSchema = z.object({
  created: z.array(z.object({ id: z.string(), bunny_video_id: z.string() })),
  existing: z.array(z.string()),
});

type ImportAnswer = z.infer<typeof answerSchema>;

type Result = SaveOutcome<TipImportOutcome, "created_count" | "tip_ids">;

/** Lo que `import_tips` recibe de cada video. */
type DraftArgument = {
  bunny_video_id: string;
  title: string;
  slug: string;
  orientation: string | null;
  duration_seconds: number | null;
  thumbnail_url: string | null;
};

/** El título en español del borrador: el de Bunny, recortado si no cabe, o
 * uno provisional si no tiene. */
function buildTitle({ id, title }: BunnyVideo): string {
  // Media pareja suelta de UTF-16 no cabe en la base y haría fallar la
  // tanda.
  const readable = title.replace(/\p{Cs}/gu, "");
  // Por caracteres y no por unidades de UTF-16: un emoji no se parte.
  const characters = Array.from(normalizeText(readable));
  const trimmed = normalizeText(
    characters.slice(0, MAX_TIP_TITLE_LENGTH).join(""),
  );
  if (trimmed !== "") return trimmed;
  return getTranslate(DEFAULT_LANGUAGE)(PROVISIONAL_TITLE_KEY, {
    code: id.slice(0, PROVISIONAL_CODE_LENGTH),
  });
}

function buildDraft(video: BunnyVideo): DraftArgument {
  const title = buildTitle(video);
  const { durationSeconds, orientation, thumbnailUrl } = describeVideo(video);
  return {
    bunny_video_id: video.id,
    title,
    slug: buildTipSlug(title),
    orientation,
    duration_seconds: durationSeconds,
    thumbnail_url: thumbnailUrl,
  };
}

async function insertDrafts(
  client: TypedSupabaseClient,
  videos: readonly BunnyVideo[],
): Promise<ImportAnswer> {
  const { data, error } = await client.rpc("import_tips", {
    p_videos: videos.map(buildDraft),
  });
  const answer = answerSchema.safeParse(data);
  if (error !== null || !answer.success) {
    throw new Error(
      `No se pudieron importar los videos: ${error?.message ?? "la base no dijo qué creó"}`,
      { cause: error ?? answer.error },
    );
  }
  return answer.data;
}

function readChosenIds(form: FormData): ReadonlySet<string> {
  return new Set(
    form
      .getAll(TIP_IMPORT_FIELD)
      .filter((value): value is string => typeof value === "string")
      .filter(isUuid),
  );
}

function describeChange({ created }: ImportAnswer): Result["change"] {
  if (created.length === 0) return null;
  return {
    entityId: null,
    entityKey: AUDIT_KEY,
    before: null,
    after: {
      created_count: created.length,
      tip_ids: created.map(({ id }) => id),
    },
  };
}

async function createDrafts(
  client: TypedSupabaseClient,
  ready: readonly BunnyVideo[],
  unavailableCount: number,
): Promise<Result> {
  const answer =
    ready.length === 0
      ? { created: [], existing: [] }
      : await insertDrafts(client, ready);
  const alreadyThere = new Set(answer.existing);
  return {
    result: {
      status: "imported",
      createdCount: answer.created.length,
      alreadyImported: ready
        .filter(({ id }) => alreadyThere.has(id))
        .map(buildTitle),
      unavailableCount,
    },
    change: describeChange(answer),
  };
}

/** Crea un borrador por cada video listo que cumple los filtros de la
 * dirección, o solo por los elegidos. Lo que manda el navegador solo dice
 * cuáles (o "todos" y con qué filtros): los datos se leen de Bunny. */
export async function importTips({
  request,
  context,
}: ActionFunctionArgs): Promise<Result> {
  const form = await request.formData();
  const isAll = form.get(TIP_IMPORT_INTENT_FIELD) === TIP_IMPORT_ALL;
  const chosen = readChosenIds(form);
  if (!isAll && chosen.size === 0) {
    return reject<TipImportOutcome>({ status: "empty" });
  }
  const library = await readBunnyLibrary();
  if (library === null) {
    return reject<TipImportOutcome>({ status: "bunnyDown" });
  }
  const client = context.get(panelSessionContext).client;
  // "Todos" es lo que la pantalla muestra: lo que todavía no es un tip y
  // cumple los filtros. Por eso un segundo envío seguido no crea nada ni nombra repetidos: nombrarlos
  // sería listar la librería entera cada vez. Solo se nombran los que otro
  // envío creó entre esta lectura y la escritura, que los resuelve
  // `import_tips`.
  const imported = isAll ? await readImportedIds(client) : new Set<string>();
  const wanted = isAll
    ? selectVideos(
        library.filter(({ id }) => !imported.has(id)),
        parseTipImportQuery(new URL(request.url).searchParams),
      )
    : library.filter(({ id }) => chosen.has(id));
  const ready = wanted.filter(({ status }) => status === "ready");
  // Lo elegido que ya no está en la librería también cuenta como no
  // importado.
  const unavailableCount = (isAll ? wanted.length : chosen.size) - ready.length;
  return createDrafts(client, ready, unavailableCount);
}
