import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

import type { TipListOutcome, TipRowView } from "~/lib/admin/tips";
import {
  isUnsentSubmission,
  type UnsentSubmission,
} from "~/lib/panel/unsent-submission";

import {
  useDepartureFocus,
  type DepartureFocus,
  type SentRow,
} from "./use-departure-focus";

/** Cuántas salidas se anuncian a la vez: las últimas. */
const MAX_NOTICES = 3;

/** La clave del envío de una fila: la comparten la fila y la lista. */
export function getRowFetcherKey(tipId: string): string {
  return `tip-classify-${tipId}`;
}

/** Lo que la lista sabe de un envío. `unsent`: no llegó la respuesta, así que
 * no se sabe si el cambio se hizo. */
export interface ListedAnswer {
  readonly tipId: string;
  readonly title: string | null;
  readonly status: TipListOutcome["status"] | "unsent";
}

interface Sent {
  /** La dirección donde se envió: al salir de ella todo vence. */
  readonly key: string;
  readonly rows: readonly SentRow[];
  /** Las respuestas, en el orden en que llegaron. */
  readonly answers: readonly ListedAnswer[];
}

export interface RowAnswers extends Omit<DepartureFocus, "watchFocus"> {
  /** Los tips cuya respuesta la lista espera o ya tiene. */
  readonly watched: readonly string[];
  /** Los que ya no están en la lista, o van a salir, y hay que anunciar. */
  readonly departed: readonly ListedAnswer[];
  /** Lo anunciado llegó con la página: un envío sin JavaScript. */
  readonly isFromDocument: boolean;
  /** Lo llama una fila al enviar. */
  readonly onSend: (tipId: string) => void;
  readonly onAnswer: (
    tipId: string,
    answer: TipListOutcome | UnsentSubmission,
  ) => void;
}

// Estos sacan el tip de los borradores: se anuncian aunque la lista nueva
// todavía no haya llegado.
function isLeaving({ status }: ListedAnswer): boolean {
  return (
    status === "published" || status === "scheduled" || status === "notDraft"
  );
}

// Un guardado también puede sacar la fila: si la lista está filtrada por
// fundamento y se le cambió.
function listDeparted(
  answers: readonly ListedAnswer[],
  rows: readonly TipRowView[],
): readonly ListedAnswer[] {
  return answers
    .filter(
      (answer) =>
        isLeaving(answer) || !rows.some(({ id }) => id === answer.tipId),
    )
    .slice(-MAX_NOTICES);
}

function addAnswer(
  sent: Sent,
  tipId: string,
  answer: TipListOutcome | UnsentSubmission,
): Sent {
  const title = sent.rows.find((row) => row.tipId === tipId)?.title ?? null;
  const listed = isUnsentSubmission(answer)
    ? { tipId, title, status: answer.status }
    : answer;
  const others = sent.answers.filter((item) => item.tipId !== tipId);
  return { ...sent, answers: [...others, listed] };
}

function addSubmission(
  sent: Sent,
  rows: readonly TipRowView[],
  tipId: string,
): Sent {
  const index = rows.findIndex(({ id }) => id === tipId);
  const title = rows[index]?.title ?? null;
  return {
    ...sent,
    rows: [
      ...sent.rows.filter((row) => row.tipId !== tipId),
      { tipId, title, index },
    ],
    answers: sent.answers.filter((answer) => answer.tipId !== tipId),
  };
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
  const { listRef, noticeRef, watchFocus } = useDepartureFocus(
    rows,
    sent.rows,
    sent.answers,
  );
  // `onSend` no cambia de identidad con cada lista.
  const latestRows = useRef(rows);
  useEffect(() => {
    latestRows.current = rows;
  });

  const onSend = useCallback(
    (tipId: string): void => {
      const shown = latestRows.current;
      watchFocus(tipId);
      setSent((current) => addSubmission(current, shown, tipId));
    },
    [watchFocus],
  );

  const onAnswer = useCallback<RowAnswers["onAnswer"]>((tipId, answer) => {
    setSent((current) => addAnswer(current, tipId, answer));
  }, []);

  const isFromDocument = sent.rows.length === 0;
  const initial = initialOutcome === undefined ? [] : [initialOutcome];
  return {
    watched: sent.rows.map(({ tipId }) => tipId),
    departed: listDeparted(isFromDocument ? initial : sent.answers, rows),
    isFromDocument,
    listRef,
    noticeRef,
    onSend,
    onAnswer,
  };
}
