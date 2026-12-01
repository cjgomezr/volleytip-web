import {
  normalizeReplyTemplateField,
  REPLY_TEMPLATE_FIELDS,
  type ReplyTemplateField,
  type ReplyTemplateFields,
} from "../admin/reply-templates";

type SomeFields = Partial<Record<ReplyTemplateField, string>>;

export interface ReplyTemplateChange {
  /** Los campos que se escriben. */
  readonly changes: SomeFields;
  /** Lo que había en ellos: la base escribe solo si sigue igual. */
  readonly expected: SomeFields;
}

/**
 * Lo que un envío cambia, campo por campo: solo lo que la persona editó
 * respecto a lo que vio. Así no se pisa lo que otra escribió mientras tanto.
 * Devuelve `"stale"` si las dos cambiaron el mismo campo.
 */
export function planReplyTemplateChange(
  stored: ReplyTemplateFields,
  {
    fields,
    painted,
  }: {
    readonly fields: ReplyTemplateFields;
    readonly painted: ReplyTemplateFields;
  },
): ReplyTemplateChange | "stale" {
  const changes: SomeFields = {};
  const expected: SomeFields = {};
  for (const field of REPLY_TEMPLATE_FIELDS) {
    const wanted = fields[field];
    if (wanted === painted[field]) continue;
    const current = normalizeReplyTemplateField(field, stored[field]);
    if (wanted === current) continue;
    if (current !== painted[field]) return "stale";
    changes[field] = wanted;
    expected[field] = stored[field];
  }
  return { changes, expected };
}
