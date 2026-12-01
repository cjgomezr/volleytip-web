import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useLocation } from "react-router";

import type { TipListOutcome, TipRowView } from "~/lib/admin/tips";

export interface Departure {
  /** El último envío que sacó un tip de los borradores. */
  readonly departed: TipListOutcome | undefined;
  /** Lo que envuelve las filas. */
  readonly listRef: RefObject<HTMLDivElement | null>;
  readonly noticeRef: RefObject<HTMLDivElement | null>;
  /** Lo llama cada fila con lo que respondió el servidor. */
  readonly onAnswer: (outcome: TipListOutcome) => void;
}

const LEAVING: readonly TipListOutcome["status"][] = [
  "published",
  "scheduled",
  "notDraft",
];

/**
 * Un tip publicado sale de la lista y se lleva su formulario: la lista guarda
 * qué pasó, para anunciarlo, y pasa el foco a la fila que quedó en su lugar o,
 * si no queda ninguna, al aviso.
 */
export function useDepartedTip(
  rows: readonly TipRowView[],
  initialOutcome: TipListOutcome | undefined,
): Departure {
  const { key } = useLocation();
  // La dirección donde llegó: al salir de ella el aviso vence.
  const [answered, setAnswered] = useState<{
    readonly outcome: TipListOutcome;
    readonly key: string;
  } | null>(null);
  if (answered !== null && answered.key !== key) setAnswered(null);
  const listRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  // Dónde estaba la fila que se fue, mientras falte moverle el foco.
  const pendingFocus = useRef<{ tipId: string; index: number } | null>(null);
  // `onAnswer` no puede cambiar de identidad: cada fila volvería a avisar.
  const latest = useRef({ rows, key });
  useEffect(() => {
    latest.current = { rows, key };
  });

  const onAnswer = useCallback((outcome: TipListOutcome): void => {
    if (!LEAVING.includes(outcome.status)) return;
    const { rows: shown, key: shownAt } = latest.current;
    const index = shown.findIndex(({ id }) => id === outcome.tipId);
    pendingFocus.current = { tipId: outcome.tipId, index };
    setAnswered({ outcome, key: shownAt });
  }, []);

  useEffect(() => {
    const pending = pendingFocus.current;
    // La fila sigue ahí hasta que llega la lista nueva.
    if (pending === null || rows.some(({ id }) => id === pending.tipId)) return;
    pendingFocus.current = null;
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) return;
    const next = rows[Math.min(Math.max(pending.index, 0), rows.length - 1)];
    const target =
      next === undefined
        ? noticeRef.current
        : listRef.current?.querySelector<HTMLElement>(`#tip-${next.id} a`);
    target?.focus();
    // Al centro: abajo la taparía la barra del celular.
    target?.scrollIntoView({ block: "center" });
  }, [rows, answered]);

  const isInitialLeaving =
    initialOutcome !== undefined && LEAVING.includes(initialOutcome.status);
  return {
    departed:
      answered?.outcome ?? (isInitialLeaving ? initialOutcome : undefined),
    listRef,
    noticeRef,
    onAnswer,
  };
}
