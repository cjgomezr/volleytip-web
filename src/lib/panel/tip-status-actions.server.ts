import { data, type ActionFunctionArgs } from "react-router";

import { FEATURED_FIELD, type TipStatusOutcome } from "../admin/tip-editor";
import { isUuid } from "../is-uuid";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { reject, type SaveOutcome } from "./editor-input.server";
import { panelSessionContext } from "./panel-middleware.server";
import { readTipRecord } from "./tip-record.server";

// Los botones del editor: retirar y destacar. Cada uno es una sola escritura.
// No hay borrar.

const NOT_FOUND_STATUS = 404;
// `no_data_found`: la función lo lanza si el tip no existe.
const MISSING_TIP_CODE = "P0002";

type RetireResult = SaveOutcome<TipStatusOutcome, "state">;
type FeatureResult = SaveOutcome<TipStatusOutcome, "featured_tip_id">;

const UNCHANGED = { result: { status: "unchanged" }, change: null } as const;

function failNotFound(): never {
  throw data(null, { status: NOT_FOUND_STATUS });
}

function readTipId({ params }: ActionFunctionArgs): string {
  const id = params.tipId ?? "";
  if (!isUuid(id)) failNotFound();
  return id;
}

function failChange(tipId: string, error: { message: string }): never {
  throw new Error(`No se pudo cambiar el tip ${tipId}: ${error.message}`, {
    cause: error,
  });
}

// Una escritura que no tocó ninguna fila: o no aplica, o el tip no existe.
async function answerUntouched(
  client: TypedSupabaseClient,
  tipId: string,
): Promise<typeof UNCHANGED> {
  if ((await readTipRecord(client, tipId)) === null) failNotFound();
  return UNCHANGED;
}

/** Retira un publicado o un programado. */
export async function retireTip(
  args: ActionFunctionArgs,
): Promise<RetireResult> {
  const tipId = readTipId(args);
  const { client } = args.context.get(panelSessionContext);
  const { data: rows, error } = await client
    .from("tips")
    .update({ status: "retired" })
    .eq("id", tipId)
    .eq("status", "published")
    .select("published_at");
  if (error !== null) failChange(tipId, error);
  const [retired] = rows;
  if (retired === undefined) return answerUntouched(client, tipId);
  const isScheduled = Date.parse(retired.published_at ?? "") > Date.now();
  return {
    result: { status: "retired" },
    change: {
      entityId: tipId,
      before: { state: isScheduled ? "scheduled" : "published" },
      after: { state: "retired" },
    },
  };
}

function describeFeatured(
  tipId: string,
  status: "featured" | "unfeatured",
  [before, after]: readonly [string | null, string | null],
): FeatureResult {
  return {
    result: { status },
    change: {
      entityId: tipId,
      before: { featured_tip_id: before },
      after: { featured_tip_id: after },
    },
  };
}

// La función quita el anterior y pone este en la misma operación.
async function feature(
  client: TypedSupabaseClient,
  tipId: string,
): Promise<FeatureResult> {
  const { data: previous, error } = await client.rpc("set_featured_tip", {
    p_tip_id: tipId,
  });
  if (error !== null) {
    if (error.code === MISSING_TIP_CODE) failNotFound();
    failChange(tipId, error);
  }
  // Los tipos generados no lo dicen, pero sin destacado anterior llega nulo.
  const previousId: string | null = previous;
  if (previousId === tipId) return UNCHANGED;
  return describeFeatured(tipId, "featured", [previousId, tipId]);
}

async function unfeature(
  client: TypedSupabaseClient,
  tipId: string,
): Promise<FeatureResult> {
  const { data: rows, error } = await client
    .from("tips")
    .update({ is_featured: false })
    .eq("id", tipId)
    .eq("is_featured", true)
    .select("id");
  if (error !== null) failChange(tipId, error);
  if (rows.length === 0) return answerUntouched(client, tipId);
  return describeFeatured(tipId, "unfeatured", [tipId, null]);
}

/** Destaca el tip de la dirección o deja de destacarlo. */
export async function featureTip(
  args: ActionFunctionArgs,
): Promise<FeatureResult> {
  const tipId = readTipId(args);
  const wanted = (await args.request.formData()).get(FEATURED_FIELD);
  if (wanted !== "true" && wanted !== "false") {
    return reject<TipStatusOutcome>({ status: "refused" });
  }
  const { client } = args.context.get(panelSessionContext);
  return wanted === "true" ? feature(client, tipId) : unfeature(client, tipId);
}
