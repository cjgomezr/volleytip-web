import { data, redirect, type ActionFunctionArgs } from "react-router";

import {
  CREATED_PARAM,
  type ReplyTemplateFields,
  type ReplyTemplateFormError,
  type ReplyTemplateSaveOutcome,
} from "../admin/reply-templates";
import type { Json } from "../database.types";
import { getRequestLanguage } from "../i18n/languages";
import { getPanelPath } from "../i18n/panel-pages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import type { AdminActionOutcome } from "./admin-action.server";
import { findBrokenRule } from "./database-rule.server";
import { reject, type SaveOutcome } from "./editor-input.server";
import { readPanelLanguages } from "./markets-view.server";
import { panelSessionContext } from "./panel-middleware.server";
import {
  planReplyTemplateChange,
  type ReplyTemplateChange,
} from "./reply-template-changes.server";
import { readReplyTemplateSubmission } from "./reply-template-input.server";
import { readStoredReplyTemplate } from "./reply-templates-reader.server";

// Crear y editar una plantilla de respuesta.

const SEE_OTHER = 303;
const NOT_FOUND_STATUS = 404;
// `no_data_found`: la función lo lanza si la plantilla no existe.
const MISSING_TEMPLATE_CODE = "P0002";
const STALE_RULE = "reply_templates_stale_check";

type CreateResult = AdminActionOutcome<
  Response | ReturnType<typeof data<ReplyTemplateSaveOutcome>>,
  "name" | "locale" | "subject" | "body" | "sort_order" | "is_active"
>;
type UpdateResult = SaveOutcome<
  ReplyTemplateSaveOutcome,
  "name" | "subject" | "body"
>;

function isCreated(value: Json): value is { id: string; sort_order: number } {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.id === "string" &&
    typeof value.sort_order === "number"
  );
}

/** Crea una plantilla activa, al final de su idioma, y vuelve a la lista. */
export async function createReplyTemplate({
  request,
  context,
}: ActionFunctionArgs): Promise<CreateResult> {
  const { client } = context.get(panelSessionContext);
  const languages = await readPanelLanguages(client);
  const submission = readReplyTemplateSubmission(await request.formData(), {
    codes: languages.map(({ code }) => code),
  });
  if (submission.status === "invalid") {
    return reject<ReplyTemplateSaveOutcome>(submission);
  }
  const { fields, locale } = submission;
  const { data: created, error } = await client.rpc("create_reply_template", {
    p_locale: locale,
    p_name: fields.name,
    p_subject: fields.subject,
    p_body: fields.body,
  });
  if (error !== null || !isCreated(created)) {
    throw new Error(
      `No se pudo crear la plantilla: ${error?.message ?? "la base no devolvió su id"}`,
      { cause: error },
    );
  }
  const list = getPanelPath("adminReplyTemplates", getRequestLanguage(request));
  return {
    result: redirect(`${list}?${CREATED_PARAM}=${created.id}`, SEE_OTHER),
    change: {
      entityId: created.id,
      before: null,
      after: {
        ...fields,
        locale,
        sort_order: created.sort_order,
        is_active: true,
      },
    },
  };
}

interface SavedTemplate {
  readonly before: { [Key in keyof ReplyTemplateFields]: string };
  readonly after: { [Key in keyof ReplyTemplateFields]: string };
}

function isFields(value: Json | undefined): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof value.name === "string" &&
    typeof value.subject === "string" &&
    typeof value.body === "string"
  );
}

function isSaved(value: Json): value is Json & SavedTemplate & object {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    isFields(value.before) &&
    isFields(value.after)
  );
}

async function writeTemplate(
  client: TypedSupabaseClient,
  id: string,
  { changes, expected }: ReplyTemplateChange,
): Promise<SavedTemplate | "stale"> {
  const { data: saved, error } = await client.rpc("save_reply_template", {
    p_id: id,
    p_changes: { ...changes },
    p_expected: { ...expected },
  });
  if (error?.code === MISSING_TEMPLATE_CODE) {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  // Otra persona guardó entre la lectura y la escritura.
  if (error !== null && findBrokenRule(error, [STALE_RULE])) return "stale";
  if (error !== null || !isSaved(saved)) {
    throw new Error(
      `No se pudo guardar la plantilla ${id}: ${error?.message ?? "la base no devolvió sus textos"}`,
      { cause: error },
    );
  }
  return saved;
}

/** Valida y guarda lo que la persona cambió en la plantilla de la dirección.
 * Responde 404 si no existe. */
export async function updateReplyTemplate({
  request,
  context,
  params,
}: ActionFunctionArgs): Promise<UpdateResult> {
  const { client } = context.get(panelSessionContext);
  const template = await readStoredReplyTemplate(
    client,
    params.templateId ?? "",
  );
  if (template === null) throw data(null, { status: NOT_FOUND_STATUS });
  const submission = readReplyTemplateSubmission(await request.formData());
  if (submission.status === "invalid") {
    return reject<ReplyTemplateSaveOutcome>(submission);
  }
  const rejectWith = (formError: ReplyTemplateFormError): UpdateResult =>
    reject<ReplyTemplateSaveOutcome>({
      status: "invalid",
      values: submission.values,
      fieldErrors: {},
      formError,
    });
  const change = planReplyTemplateChange(template.fields, submission);
  if (change === "stale") return rejectWith("stale");
  if (Object.keys(change.changes).length === 0) {
    return { result: { status: "unchanged" }, change: null };
  }
  const saved = await writeTemplate(client, template.id, change);
  if (saved === "stale") return rejectWith("stale");
  return {
    result: { status: "saved" },
    // Lo que la base leyó con la fila bloqueada.
    change: { entityId: template.id, ...saved },
  };
}
