import { syncEditedField, type FieldPair, type FieldState } from "./field-sync";
import { normalizeFaqPart, type FaqPart } from "./faqs";

/** `syncEditedField` con la limpieza de las preguntas. */
export function syncFaqField(part: FaqPart, state: FieldState): FieldPair {
  return syncEditedField((text) => normalizeFaqPart(part, text), state);
}
