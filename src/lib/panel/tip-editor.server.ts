import { isDeepStrictEqual } from "node:util";

import { data, type ActionFunctionArgs } from "react-router";

import {
  TIP_VIDEO_FIELD,
  type TipFieldError,
  type TipFormError,
  type TipSaveOutcome,
} from "../admin/tip-editor";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { findBrokenRule } from "./database-rule.server";
import { reject, type SaveOutcome } from "./editor-input.server";
import { readActiveLanguages } from "./markets-view.server";
import { panelSessionContext } from "./panel-middleware.server";
import {
  buildTipAuditSnapshots,
  parseSavedTip,
  type AuditedTipField,
  type SavedTip,
} from "./tip-audit.server";
import {
  readTipSubmission,
  type FieldErrorMap,
  type FieldValues,
  type TipSubmission,
} from "./tip-input.server";
import {
  isSlugLocked,
  readTipRecord,
  type TipRecord,
} from "./tip-record.server";
import { checkVideoForPublish, type VerifiedVideo } from "./tip-video.server";

// Guardar y publicar un tip. La base escribe el tip y sus textos en una sola
// operación (`save_tip`).

const NOT_FOUND_STATUS = 404;
// `no_data_found`: la función lo lanza si el tip no existe.
const MISSING_TIP_CODE = "P0002";
const UNIQUE_VIOLATION_CODE = "23505";
const SLUG_KEY = "tips_slug_key";
// Reglas que solo se rompen si el tip cambió después de leerlo.
const STALE_RULES = [
  "tips_video_changed_check",
  "tips_published_spanish_check",
  "tips_published_complete_check",
] as const;

export type TipIntent = "save" | "publish";

type Result = SaveOutcome<TipSaveOutcome, AuditedTipField>;

interface Rejected {
  readonly values: FieldValues;
  readonly fieldErrors?: FieldErrorMap;
  readonly formError?: TipFormError;
}

function rejectTip({ values, fieldErrors = {}, formError }: Rejected): Result {
  return reject<TipSaveOutcome>({
    status: "invalid",
    values,
    fieldErrors,
    formError: formError ?? null,
  });
}

type WriteRejection =
  | { readonly fieldErrors: Readonly<Record<string, TipFieldError>> }
  | { readonly formError: TipFormError };

function failNotFound(): never {
  throw data(null, { status: NOT_FOUND_STATUS });
}

/** Por qué la base no aceptó un guardado, o nulo si no es un rechazo que se
 * pueda explicar. */
export function readRejection(error: {
  code: string;
  message: string;
}): WriteRejection | null {
  if (
    error.code === UNIQUE_VIOLATION_CODE &&
    error.message.includes(SLUG_KEY)
  ) {
    return { fieldErrors: { slug: "slugTaken" } };
  }
  if (findBrokenRule(error, ["tips_slug_locked_check"])) {
    return { fieldErrors: { slug: "slugLocked" } };
  }
  return findBrokenRule(error, STALE_RULES) ? { formError: "changed" } : null;
}

interface Write {
  readonly tipId: string;
  readonly submission: TipSubmission;
  readonly isPublish: boolean;
  readonly video: VerifiedVideo | null;
}

// Los argumentos nulos de la función llegan como nulos: los tipos generados
// no los admiten, así que van en un objeto aparte.
function buildArguments({ tipId, submission, isPublish, video }: Write): {
  p_tip_id: string;
  p_slug: string;
  p_translations: TipSubmission["translations"][number][];
  p_removed_locales: string[];
  p_publish: boolean;
} & Record<
  | "p_fundamental"
  | "p_level"
  | "p_tiktok_url"
  | "p_promo"
  | "p_published_at"
  | "p_video",
  never
> {
  const optional = {
    p_fundamental: submission.fundamental,
    p_level: submission.level,
    p_tiktok_url: submission.tiktokUrl,
    p_promo: submission.promo === null ? null : { type: submission.promo },
    p_published_at: submission.publishedAt,
    p_video: video,
  };
  return {
    ...(optional as Record<keyof typeof optional, never>),
    p_tip_id: tipId,
    p_slug: submission.slug,
    p_translations: [...submission.translations],
    p_removed_locales: [...submission.removedLocales],
    p_publish: isPublish,
  };
}

async function writeTip(
  client: TypedSupabaseClient,
  write: Write,
): Promise<SavedTip | WriteRejection> {
  const { data: answer, error } = await client.rpc(
    "save_tip",
    buildArguments(write),
  );
  if (error !== null) {
    if (error.code === MISSING_TIP_CODE) failNotFound();
    const rejection = readRejection(error);
    if (rejection !== null) return rejection;
  }
  const saved = error === null ? parseSavedTip(answer) : null;
  if (saved === null) {
    throw new Error(
      `No se pudo guardar el tip ${write.tipId}: ${error?.message ?? "la base no devolvió sus datos"}`,
      { cause: error },
    );
  }
  return saved;
}

export function pickStatus(
  { before, after }: SavedTip,
  intent: TipIntent,
): Exclude<TipSaveOutcome["status"], "invalid"> {
  if (isDeepStrictEqual(before, after)) return "unchanged";
  if (intent === "save") return "saved";
  return after.state === "scheduled" ? "scheduled" : "published";
}

async function readSubmission(
  client: TypedSupabaseClient,
  tip: TipRecord,
  { request, intent }: { request: Request; intent: TipIntent },
): Promise<ReturnType<typeof readTipSubmission>> {
  const languages = await readActiveLanguages(client);
  return readTipSubmission(await request.formData(), {
    codes: languages.map(({ code }) => code),
    storedSlug: tip.slug,
    isSlugLocked: isSlugLocked(tip),
    storedPublishedAt: tip.published_at,
    mustBeComplete: intent === "publish" || tip.status === "published",
  });
}

// Mover un publicado a una fecha futura lo vuelve a programar.
function isRescheduled(
  tip: TipRecord,
  { publishedAt }: TipSubmission,
): boolean {
  return (
    tip.status === "published" &&
    publishedAt !== null &&
    publishedAt !== tip.published_at &&
    Date.parse(publishedAt) > Date.now()
  );
}

// Con todo revisado, escribe. Publicar y reprogramar le preguntan antes a
// Bunny por el video, también si hay otras faltas: se marcan todas de una vez.
async function applySubmission(
  client: TypedSupabaseClient,
  tip: TipRecord,
  { submission, intent }: { submission: TipSubmission; intent: TipIntent },
): Promise<Result> {
  const { values } = submission;
  const needsVideo = intent === "publish" || isRescheduled(tip, submission);
  const check = needsVideo ? await checkVideoForPublish(tip) : undefined;
  const videoErrors: FieldErrorMap =
    check && "error" in check ? { [TIP_VIDEO_FIELD]: check.error } : {};
  const fieldErrors = { ...submission.fieldErrors, ...videoErrors };
  if (Object.keys(fieldErrors).length > 0) {
    return rejectTip({ values, fieldErrors });
  }
  const written = await writeTip(client, {
    tipId: tip.id,
    submission,
    isPublish: intent === "publish",
    video: check && "video" in check ? check.video : null,
  });
  if (!("before" in written)) return rejectTip({ values, ...written });
  const status = pickStatus(written, intent);
  if (status === "unchanged") return { result: { status }, change: null };
  return {
    result: { status },
    change: { entityId: tip.id, ...buildTipAuditSnapshots(written) },
  };
}

/** Valida y guarda el tip de la dirección y, con `publish`, lo publica o
 * programa. Responde 404 si no existe. */
export async function saveTip(
  { request, context, params }: ActionFunctionArgs,
  intent: TipIntent,
): Promise<Result> {
  const { client } = context.get(panelSessionContext);
  const tip = await readTipRecord(client, params.tipId ?? "");
  if (tip === null) failNotFound();
  const read = await readSubmission(client, tip, { request, intent });
  if (read.kind === "malformed") {
    return rejectTip({ values: read.values, formError: "malformed" });
  }
  return applySubmission(client, tip, {
    submission: read.submission,
    intent,
  });
}
