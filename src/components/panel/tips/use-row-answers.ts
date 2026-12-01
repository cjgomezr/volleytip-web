import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useLocation } from "react-router";

import type { TipListOutcome, TipRowView } from "~/lib/admin/tips";

/** Cuántas salidas se anuncian a la vez: las últimas. */
const MAX_NOTICES = 3;

/** La clave del envío de una fila: la comparten la fila y la lista. */
export function getRowFetcherKey(tipId: string): string {
  return `tip-classify-${tipId}`;
}

/** Un tip desde cuya fila se envió algo. */
interface SentRow {
  readonly tipId: string;
  /** Dónde estaba su fila al enviar. */
  readonly index: number;
}

interface Sent {
  /** La dirección donde se envió: al salir de ella todo vence. */
  readonly key: string;
  readonly rows: readonly SentRow[];
  /** Las respuestas, en el orden en que llegaron. */
  readonly answers: readonly TipListOutcome[];
}

export interface RowAnswers {
  /** Los tips cuya respuesta la lista espera o ya tiene. */
  readonly watched: readonly string[];
  /** Los que ya no están en la lista, o van a salir, y hay que anunciar. */
  readonly departed: readonly TipListOutcome[];
  /** Lo que envuelve las filas. */
  readonly listRef: RefObject<HTMLDivElement | null>;
  readonly noticeRef: RefObject<HTMLDivElement | null>;
  /** Lo llama una fila al enviar. */
  readonly onSend: (tipId: string) => void;
  readonly onAnswer: (outcome: TipListOutcome) => void;
}

// Estos sacan el tip de los borradores: se anuncian aunque la lista nueva
// todavía no haya llegado.
function isLeaving({ status }: TipListOutcome): boolean {
  return (
    status === "published" || status === "scheduled" || status === "notDraft"
  );
}

// Un guardado también puede sacar la fila: si la lista está filtrada por
// fundamento y se le cambió.
function listDeparted(
  answers: readonly TipListOutcome[],
  rows: readonly TipRowView[],
): readonly TipListOutcome[] {
  return answers
    .filter(
      (answer) =>
        isLeaving(answer) || !rows.some(({ id }) => id === answer.tipId),
    )
    .slice(-MAX_NOTICES);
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

/**
 * Un tip publicado sale de la lista y se lleva su fila, a veces antes de que
 * llegue su respuesta (otro envío ya trajo la lista nueva). Por eso la lista
 * también escucha cada envío, anuncia los que salen y recoge el foco.
 */
export function useRowAnswers(
  rows: readonly TipRowView[],
  initialOutcome: TipListOutcome | undefined,
): RowAnswers {
  const { key } = useLocation();
  const [sent, setSent] = useState<Sent>({ key, rows: [], answers: [] });
  if (sent.key !== key) setSent({ key, rows: [], answers: [] });
  const listRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  // Los envíos cuya fila todavía puede salir sin que se haya movido el foco.
  const unfocused = useRef(new Set<string>());
  // `onSend` no cambia de identidad con cada lista.
  const latestRows = useRef(rows);
  useEffect(() => {
    latestRows.current = rows;
  });

  const onSend = useCallback((tipId: string): void => {
    const index = latestRows.current.findIndex(({ id }) => id === tipId);
    unfocused.current.add(tipId);
    setSent((current) => ({
      ...current,
      rows: [
        ...current.rows.filter((row) => row.tipId !== tipId),
        { tipId, index },
      ],
      answers: current.answers.filter((answer) => answer.tipId !== tipId),
    }));
  }, []);

  const onAnswer = useCallback((outcome: TipListOutcome): void => {
    setSent((current) => ({
      ...current,
      answers: [
        ...current.answers.filter(({ tipId }) => tipId !== outcome.tipId),
        outcome,
      ],
    }));
  }, []);

  useEffect(() => {
    for (const { tipId } of sent.answers) {
      const isGone = !rows.some(({ id }) => id === tipId);
      if (!isGone || !unfocused.current.delete(tipId)) continue;
      const index = sent.rows.find((row) => row.tipId === tipId)?.index ?? 0;
      const next = rows[Math.min(index, rows.length - 1)];
      moveLostFocus(listRef.current, noticeRef.current, next?.id);
    }
  }, [rows, sent]);

  // Sin JavaScript la página llega con la respuesta ya puesta.
  const initial = initialOutcome === undefined ? [] : [initialOutcome];
  const answers = sent.rows.length === 0 ? initial : sent.answers;
  return {
    watched: sent.rows.map(({ tipId }) => tipId),
    departed: listDeparted(answers, rows),
    listRef,
    noticeRef,
    onSend,
    onAnswer,
  };
}
