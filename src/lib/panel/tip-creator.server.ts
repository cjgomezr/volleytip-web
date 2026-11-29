import { redirect, type ActionFunctionArgs } from "react-router";
import { z } from "zod";

import { normalizeText } from "../admin/site-texts";
import {
  MAX_TIP_TITLE_LENGTH,
  TIP_TITLE_FIELD,
  type TipCreateOutcome,
} from "../admin/tips";
import { getRequestLanguage } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { buildTipSlug } from "../tip-slug";
import type { AdminActionOutcome } from "./admin-action.server";
import { findTextError, reject, type Rejection } from "./editor-input.server";
import { panelSessionContext } from "./panel-middleware.server";

const SEE_OTHER = 303;

const createdSchema = z.object({ id: z.string(), slug: z.string() });

type CreateResult = AdminActionOutcome<
  Response | Rejection<TipCreateOutcome>,
  "status" | "slug" | "translations"
>;

async function insertDraft(
  client: TypedSupabaseClient,
  title: string,
): Promise<z.infer<typeof createdSchema>> {
  const { data, error } = await client.rpc("create_tip", {
    p_title: title,
    p_slug: buildTipSlug(title),
  });
  const created = createdSchema.safeParse(data);
  if (error !== null || !created.success) {
    throw new Error(
      `No se pudo crear el tip: ${error?.message ?? "la base no devolvió su id"}`,
      { cause: error ?? created.error },
    );
  }
  return created.data;
}

/** Crea un borrador con el título en español y lleva a su dirección de
 * edición. */
export async function createTip({
  request,
  context,
}: ActionFunctionArgs): Promise<CreateResult> {
  const { client } = context.get(panelSessionContext);
  const sent = (await request.formData()).get(TIP_TITLE_FIELD);
  const typed = typeof sent === "string" ? sent : "";
  const error = findTextError(typed, {
    maxLength: MAX_TIP_TITLE_LENGTH,
    isRequired: true,
  });
  if (error !== undefined) {
    return reject<TipCreateOutcome>({
      status: "invalid",
      title: typed,
      error,
    });
  }
  const title = normalizeText(typed);
  const { id, slug } = await insertDraft(client, title);
  const editPath = getPanelPath("adminTip", getRequestLanguage(request), {
    tipId: id,
  });
  return {
    result: redirect(editPath, SEE_OTHER),
    change: {
      entityId: id,
      before: null,
      after: { status: "draft", slug, translations: { es: { title } } },
    },
  };
}
