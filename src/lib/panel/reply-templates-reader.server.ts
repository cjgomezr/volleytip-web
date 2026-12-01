import type { LoaderFunctionArgs } from "react-router";

import {
  CREATED_PARAM,
  type ReplyTemplateEditorView,
  type ReplyTemplateFields,
  type ReplyTemplateListView,
} from "../admin/reply-templates";
import { isUuid } from "../is-uuid";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { readPanelLanguages } from "./markets-view.server";
import { panelSessionContext } from "./panel-middleware.server";

// Las plantillas de respuesta como las ve el panel: todas, con la sesión de un
// admin.

const COLUMNS = "id, name, locale, subject, body, is_active";

export interface StoredReplyTemplate {
  readonly id: string;
  readonly locale: string;
  readonly isActive: boolean;
  readonly fields: ReplyTemplateFields;
}

interface ReplyTemplateRecord extends ReplyTemplateFields {
  readonly id: string;
  readonly locale: string;
  readonly is_active: boolean;
}

function toStoredTemplate({
  id,
  locale,
  is_active,
  name,
  subject,
  body,
}: ReplyTemplateRecord): StoredReplyTemplate {
  return {
    id,
    locale,
    isActive: is_active,
    fields: { name, subject, body },
  };
}

function failReading(error: { message: string }): never {
  throw new Error(`No se pudieron leer las plantillas: ${error.message}`, {
    cause: error,
  });
}

// El mismo orden que `move_reply_template` en la base.
async function readAllTemplates(
  client: TypedSupabaseClient,
): Promise<readonly StoredReplyTemplate[]> {
  const { data, error } = await client
    .from("reply_templates")
    .select(COLUMNS)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error !== null) failReading(error);
  return data.map(toStoredTemplate);
}

/** Una plantilla, o `null` si no existe. */
export async function readStoredReplyTemplate(
  client: TypedSupabaseClient,
  id: string,
): Promise<StoredReplyTemplate | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await client
    .from("reply_templates")
    .select(COLUMNS)
    .eq("id", id);
  if (error !== null) failReading(error);
  const [record] = data;
  return record === undefined ? null : toStoredTemplate(record);
}

/** Lo que pinta la lista. Es el loader de la lista y de las rutas de sus
 * botones, que sin JavaScript la vuelven a pintar. */
export async function loadReplyTemplateList({
  request,
  context,
}: LoaderFunctionArgs): Promise<ReplyTemplateListView> {
  const { client } = context.get(panelSessionContext);
  // Los idiomas desactivados también: sus plantillas se siguen editando.
  const [templates, languages] = await Promise.all([
    readAllTemplates(client),
    readPanelLanguages(client),
  ]);
  const asked = new URL(request.url).searchParams.get(CREATED_PARAM);
  return {
    groups: languages.map(({ code, name }) => ({
      code,
      name,
      templates: templates
        .filter(({ locale }) => locale === code)
        .map(({ id, isActive, fields }) => ({
          id,
          name: fields.name,
          isActive,
        })),
    })),
    // Viene de la dirección: solo vale si está en la lista.
    createdId: templates.find(({ id }) => id === asked)?.id ?? null,
  };
}

/** Lo que pinta el editor de una plantilla, o el de una nueva sin
 * `template`. */
export async function buildReplyTemplateEditorView(
  client: TypedSupabaseClient,
  template: StoredReplyTemplate | null,
): Promise<ReplyTemplateEditorView> {
  const languages = await readPanelLanguages(client);
  const defaultCode = languages.find(({ isDefault }) => isDefault)?.code;
  if (defaultCode === undefined) {
    throw new Error("La tabla de idiomas no tiene un idioma por defecto.");
  }
  return {
    templateId: template?.id ?? null,
    isActive: template?.isActive ?? null,
    locale: template?.locale ?? defaultCode,
    languages: languages.map(({ code, name }) => ({ code, name })),
    fields: template?.fields ?? { name: "", subject: "", body: "" },
  };
}
