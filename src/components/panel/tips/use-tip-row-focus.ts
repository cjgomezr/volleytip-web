import { useEffect, useRef, type RefObject } from "react";

import type { TipListOutcome } from "~/lib/admin/tips";

function hasLostFocus(): boolean {
  const focused = document.activeElement;
  return focused === null || focused === document.body;
}

/**
 * Después de un envío que deja la fila en la lista, el foco queda en el botón
 * que se usó, y a la vista. Si la persona ya pasó a otra fila, no se le
 * quita. Devuelve el ref de la fila donde se busca.
 */
export function useSubmittedRowFocus(
  /** La respuesta ya asentada, o nada mientras envía. */
  outcome: TipListOutcome | undefined,
  intent: "save" | "publish",
): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(outcome);
  useEffect(() => {
    const row = ref.current;
    // La respuesta con que se pinta la fila (sin JavaScript) no mueve nada.
    if (outcome === undefined || outcome === focused.current) return;
    focused.current = outcome;
    if (row === null) return;
    if (!hasLostFocus() && !row.contains(document.activeElement)) return;
    const button =
      row.querySelector<HTMLElement>(`[data-intent="${intent}"] button`) ??
      row.querySelector<HTMLElement>('[data-intent="save"] button');
    button?.focus();
    button?.scrollIntoView({ block: "nearest" });
  }, [outcome, intent]);
  return ref;
}
