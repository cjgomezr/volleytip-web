import { data, type ActionFunctionArgs } from "react-router";

import {
  DIRECTION_FIELD,
  type ReplyTemplateDirection,
  type ReplyTemplateListOutcome,
} from "../admin/reply-templates";
import type { Json } from "../database.types";
import { isUuid } from "../is-uuid";
import { reject, type SaveOutcome } from "./editor-input.server";
import { panelSessionContext } from "./panel-middleware.server";

// Los botones de la lista: subir, bajar, desactivar y activar. Cada uno es una
// función de la base, que decide con la fila bloqueada. No hay borrar.

const NOT_FOUND_STATUS = 404;
// `no_data_found`: las funciones lo lanzan si la plantilla no existe.
const MISSING_TEMPLATE_CODE = "P0002";

type StatusResult = SaveOutcome<ReplyTemplateListOutcome, "is_active">;
type MoveResult = SaveOutcome<ReplyTemplateListOutcome, "position">;

function readTemplateId({ params }: ActionFunctionArgs): string {
  const id = params.templateId ?? "";
  if (!isUuid(id)) throw data(null, { status: NOT_FOUND_STATUS });
  return id;
}

function failChange(
  templateId: string,
  error: { code: string; message: string },
): never {
  if (error.code === MISSING_TEMPLATE_CODE) {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  throw new Error(
    `No se pudo cambiar la plantilla ${templateId}: ${error.message}`,
    { cause: error },
  );
}

function unchanged(templateId: string): {
  result: ReplyTemplateListOutcome;
  change: null;
} {
  return { result: { status: "unchanged", templateId }, change: null };
}

/** Activa o desactiva la plantilla de la dirección. */
export async function setReplyTemplateActive(
  args: ActionFunctionArgs,
  isActive: boolean,
): Promise<StatusResult> {
  const templateId = readTemplateId(args);
  const { client } = args.context.get(panelSessionContext);
  const { data: hasChanged, error } = await client.rpc(
    "set_reply_template_active",
    { p_id: templateId, p_is_active: isActive },
  );
  if (error !== null) failChange(templateId, error);
  // Otra persona ya la dejó así.
  if (!hasChanged) return unchanged(templateId);
  return {
    result: { status: isActive ? "activated" : "deactivated", templateId },
    change: {
      entityId: templateId,
      before: { is_active: !isActive },
      after: { is_active: isActive },
    },
  };
}

function isMove(value: Json): value is { from: number; to: number } {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.from === "number" &&
    typeof value.to === "number"
  );
}

function readDirection(formData: FormData): ReplyTemplateDirection | null {
  const value = formData.get(DIRECTION_FIELD);
  return value === "up" || value === "down" ? value : null;
}

/** Sube o baja un lugar, dentro de su idioma, la plantilla de la dirección. */
export async function moveReplyTemplate(
  args: ActionFunctionArgs,
): Promise<MoveResult> {
  const templateId = readTemplateId(args);
  const direction = readDirection(await args.request.formData());
  if (direction === null) {
    return reject<ReplyTemplateListOutcome>({
      status: "invalid",
      templateId,
      error: "malformed",
    });
  }
  const { client } = args.context.get(panelSessionContext);
  const { data: move, error } = await client.rpc("move_reply_template", {
    p_id: templateId,
    p_direction: direction,
  });
  if (error !== null) failChange(templateId, error);
  // Nulo: ya estaba en el extremo.
  if (!isMove(move)) return unchanged(templateId);
  return {
    result: { status: "moved", templateId, direction, position: move.to },
    change: {
      entityId: templateId,
      before: { position: move.from },
      after: { position: move.to },
    },
  };
}
