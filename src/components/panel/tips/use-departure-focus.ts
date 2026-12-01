import { useCallback, useEffect, useRef, type RefObject } from "react";

import type { TipRowView } from "~/lib/admin/tips";

/** Un tip desde cuya fila se envió algo. */
export interface SentRow {
  readonly tipId: string;
  /** Cómo se llamaba y dónde estaba al enviar. */
  readonly title: string | null;
  readonly index: number;
}

export interface DepartureFocus {
  /** Lo que envuelve las filas. */
  readonly listRef: RefObject<HTMLDivElement | null>;
  readonly noticeRef: RefObject<HTMLDivElement | null>;
  /** Vuelve a vigilar un tip: se envió desde su fila. */
  readonly watchFocus: (tipId: string) => void;
}

// Pasa el foco a la fila que quedó donde estaba la que salió o, si no queda
// ninguna, al aviso. Solo si el foco se quedó sin dueño.
function moveLostFocus(
  list: HTMLElement | null,
  notice: HTMLElement | null,
  nextId: string | undefined,
): void {
  const focused = document.activeElement;
  if (focused !== null && focused !== document.body) return;
  const target =
    nextId === undefined
      ? notice
      : list?.querySelector<HTMLElement>(`#tip-${nextId} a`);
  target?.focus();
  // Al centro: abajo la taparía la barra del celular.
  target?.scrollIntoView({ block: "center" });
}

/** Cuando la fila de un envío ya respondido sale de la lista, recoge el foco
 * una sola vez. */
export function useDepartureFocus(
  rows: readonly TipRowView[],
  sent: readonly SentRow[],
  answers: readonly { readonly tipId: string }[],
): DepartureFocus {
  const listRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  // Los envíos cuya fila todavía puede salir sin que se haya movido el foco.
  const unfocused = useRef(new Set<string>());
  const watchFocus = useCallback((tipId: string): void => {
    unfocused.current.add(tipId);
  }, []);

  useEffect(() => {
    for (const { tipId } of answers) {
      const isGone = !rows.some(({ id }) => id === tipId);
      if (!isGone || !unfocused.current.delete(tipId)) continue;
      const index = sent.find((row) => row.tipId === tipId)?.index ?? 0;
      const next = rows[Math.min(index, rows.length - 1)];
      moveLostFocus(listRef.current, noticeRef.current, next?.id);
    }
  }, [rows, sent, answers]);

  return { listRef, noticeRef, watchFocus };
}
