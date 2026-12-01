import { isDeepStrictEqual } from "node:util";

import { data, type ActionFunctionArgs } from "react-router";

import type {
  TipClassifyChoices,
  TipListOutcome,
  TipRowError,
} from "../admin/tips";
import type { TipFieldError } from "../admin/tip-editor";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { TIP_FUNDAMENTALS, TIP_LEVELS } from "../tips";
import { reject, type SaveOutcome } from "./editor-input.server";
import { readActiveLanguages } from "./markets-view.server";
import { panelSessionContext } from "./panel-middleware.server";
import {
  buildTipAuditSnapshots,
  parseSavedTip,
  type AuditedTipField,
  type SavedTip,
} from "./tip-audit.server";
import { buildStoredFields } from "./tip-editor-reader.server";
import { pickStatus, readRejection, type TipIntent } from "./tip-editor.server";
import { readTipSubmission } from "./tip-input.server";
import {
  isSlugLocked,
  readTipRecord,
  type TipRecord,
} from "./tip-record.server";
import { checkVideoForPublish, type VerifiedVideo } from "./tip-video.server";

// Los botones de cada borrador en la lista: guardar la clasificación y
// publicar. Las reglas son las del editor; lo que cambia es que la lista solo
// manda fundamento y nivel, y el resto es lo guardado.

const NOT_FOUND_STATUS = 404;
// `no_data_found`: la función lo lanza si el tip no existe.
const MISSING_TIP_CODE = "P0002";

type Result = SaveOutcome<TipListOutcome, AuditedTipField>;

/** El tip y lo que se eligió en su fila. */
interface RowSubmission {
  readonly tip: TipRecord;
  readonly choices: TipClassifyChoices;
}

type PublishCheck =
  | { readonly errors: readonly TipRowError[] }
  | { readonly video: VerifiedVideo };

function failNotFound(): never {
  throw data(null, { status: NOT_FOUND_STATUS });
}

function identify({ id, tip_translations }: TipRecord): {
  tipId: string;
  title: string | null;
} {
  const spanish = tip_translations.find(({ locale }) => locale === "es");
  return { tipId: id, title: spanish?.title ?? null };
}

function rejectRow(
  { tip, choices }: RowSubmission,
  errors: readonly TipRowError[],
): Result {
  return reject<TipListOutcome>({
    ...identify(tip),
    status: "invalid",
    errors,
    choices,
  });
}

// No es un error de lo enviado: con un 200 la lista se vuelve a pedir y la
// fila sale de los borradores.
function answerNotDraft(tip: TipRecord): Result {
  return { result: { ...identify(tip), status: "notDraft" }, change: null };
}

/** Un valor de la lista, o vacío. Nulo: no llegó o no está en ella. */
function readChoice(
  value: FormDataEntryValue | null,
  known: readonly string[],
): string | null {
  const isKnown =
    typeof value === "string" && (value === "" || known.includes(value));
  return isKnown ? value : null;
}

function readChoices(formData: FormData): {
  readonly choices: TipClassifyChoices;
  readonly isValid: boolean;
} {
  const fundamental = formData.get("fundamental");
  const level = formData.get("level");
  return {
    choices: {
      fundamental: typeof fundamental === "string" ? fundamental : "",
      level: typeof level === "string" ? level : "",
    },
    isValid:
      readChoice(fundamental, TIP_FUNDAMENTALS) !== null &&
      readChoice(level, TIP_LEVELS) !== null,
  };
}

// La fila solo puede explicar lo que se resuelve en ella o es del video.
function toRowError(error: TipFieldError): TipRowError {
  switch (error) {
    case "publishNeedsTitle":
    case "publishNeedsFundamental":
    case "publishNeedsLevel":
      return error;
    default:
      return "needsEditor";
  }
}

// Lo que se publica es lo guardado más lo elegido: pasa por la misma
// validación que un envío del editor.
async function findStoredErrors(
  client: TypedSupabaseClient,
  { tip, choices }: RowSubmission,
): Promise<readonly TipRowError[]> {
  const languages = await readActiveLanguages(client);
  const codes = languages.map(({ code }) => code);
  const formData = new FormData();
  const fields = { ...buildStoredFields(tip, codes), ...choices };
  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }
  const read = readTipSubmission(formData, {
    codes,
    storedSlug: tip.slug,
    isSlugLocked: isSlugLocked(tip),
    storedPublishedAt: tip.published_at,
    mustBeComplete: true,
  });
  if (read.kind === "malformed") return ["needsEditor"];
  return Object.values(read.submission.fieldErrors).map(toRowError);
}

// Como en el editor, Bunny se consulta aunque haya otras faltas: se dicen
// todas de una vez.
async function checkPublish(
  client: TypedSupabaseClient,
  submission: RowSubmission,
): Promise<PublishCheck> {
  const stored = await findStoredErrors(client, submission);
  const check = await checkVideoForPublish(submission.tip);
  // El editor solo devuelve errores del video.
  const videoErrors = "error" in check ? [check.error as TipRowError] : [];
  const errors = [...new Set([...stored, ...videoErrors])];
  return "video" in check && errors.length === 0 ? check : { errors };
}

function buildAccepted(
  tip: TipRecord,
  saved: SavedTip,
  intent: TipIntent,
): Result {
  const result = { ...identify(tip), status: pickStatus(saved, intent) };
  if (isDeepStrictEqual(saved.before, saved.after)) {
    return { result, change: null };
  }
  return {
    result,
    change: { entityId: tip.id, ...buildTipAuditSnapshots(saved) },
  };
}

async function writeRow(
  client: TypedSupabaseClient,
  submission: RowSubmission,
  { intent, video }: { intent: TipIntent; video: VerifiedVideo | null },
): Promise<Result> {
  const { tip, choices } = submission;
  const { data: answer, error } = await client.rpc("classify_draft_tip", {
    p_tip_id: tip.id,
    p_publish: intent === "publish",
    // Lo vacío no se manda: la función lo toma como nulo.
    p_fundamental: TIP_FUNDAMENTALS.find((v) => v === choices.fundamental),
    p_level: TIP_LEVELS.find((v) => v === choices.level),
    p_video: video ?? undefined,
  });
  if (error?.code === MISSING_TIP_CODE) failNotFound();
  if (error !== null && readRejection(error) !== null) {
    return rejectRow(submission, ["changed"]);
  }
  if (error === null && answer === null) return answerNotDraft(tip);
  const saved = error === null ? parseSavedTip(answer) : null;
  if (saved === null) {
    throw new Error(
      `No se pudo guardar el tip ${tip.id}: ${error?.message ?? "la base no devolvió sus datos"}`,
      { cause: error },
    );
  }
  return buildAccepted(tip, saved, intent);
}

/** Guarda la clasificación del borrador de la dirección y, con `publish`, lo
 * publica o programa. Responde 404 si no existe. */
export async function classifyListedTip(
  { request, context, params }: ActionFunctionArgs,
  intent: TipIntent,
): Promise<Result> {
  const { client } = context.get(panelSessionContext);
  const tip = await readTipRecord(client, params.tipId ?? "");
  if (tip === null) failNotFound();
  const { choices, isValid } = readChoices(await request.formData());
  const submission = { tip, choices };
  if (!isValid) return rejectRow(submission, ["malformed"]);
  if (tip.status !== "draft") return answerNotDraft(tip);
  if (intent === "save") {
    return writeRow(client, submission, { intent, video: null });
  }
  const check = await checkPublish(client, submission);
  if ("errors" in check) return rejectRow(submission, check.errors);
  return writeRow(client, submission, { intent, video: check.video });
}
