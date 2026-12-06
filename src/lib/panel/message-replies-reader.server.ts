// La conversación de un mensaje y las plantillas para contestarlo, leídas con
// la sesión de un admin.

import type { ReplyTemplateChoice } from "../admin/message-replies";
import type { Database } from "../database.types";
import type { TypedSupabaseClient } from "../supabase/typed-client";

const REPLY_COLUMNS =
  "id, subject, body, status, error, created_at, author:profiles(full_name, email), email:email_log(status, next_attempt_at), attachments:message_attachments(id, position, original_name, size_bytes)";

type Enums = Database["public"]["Enums"];

export interface StoredReply {
  readonly id: string;
  readonly subject: string;
  readonly body: string;
  readonly status: Enums["reply_status"];
  readonly error: string | null;
  readonly created_at: string;
  readonly author: {
    readonly full_name: string | null;
    readonly email: string | null;
  } | null;
  /** La fila de su correo, si llegó a quedar registrado. */
  readonly email: {
    readonly status: Enums["email_status"];
    readonly next_attempt_at: string | null;
  } | null;
  readonly attachments: readonly {
    readonly id: string;
    readonly position: number;
    readonly original_name: string;
    readonly size_bytes: number;
  }[];
}

/** Las respuestas del equipo, de la más antigua a la más nueva. */
export async function readReplies(
  client: TypedSupabaseClient,
  messageId: string,
): Promise<readonly StoredReply[]> {
  const { data, error } = await client
    .from("message_replies")
    .select(REPLY_COLUMNS)
    .eq("message_id", messageId)
    .eq("direction", "outbound")
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error !== null) {
    throw new Error(
      `No se pudieron leer las respuestas de ${messageId}: ${error.message}`,
      { cause: error },
    );
  }
  return data;
}

/** Las plantillas activas de un idioma, en su orden. */
export async function readActiveTemplates(
  client: TypedSupabaseClient,
  locale: string,
): Promise<readonly ReplyTemplateChoice[]> {
  const { data, error } = await client
    .from("reply_templates")
    .select("id, name, subject, body")
    .eq("locale", locale)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error !== null) {
    throw new Error(`No se pudieron leer las plantillas: ${error.message}`, {
      cause: error,
    });
  }
  return data;
}
