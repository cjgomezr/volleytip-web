import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import type { TipListOutcome } from "~/lib/admin/tips";
import {
  withoutUnsent,
  type UnsentSubmission,
} from "~/lib/panel/unsent-submission";

import { getRowFetcherKey } from "./use-row-answers";

/**
 * Escucha el envío de una fila desde la lista, que no se desmonta: así su
 * respuesta llega aunque la fila ya no esté. No pinta nada.
 */
export function TipAnswerWatcher({
  tipId,
  onAnswer,
}: {
  readonly tipId: string;
  readonly onAnswer: (outcome: TipListOutcome) => void;
}): null {
  const { data } = useFetcher<TipListOutcome | UnsentSubmission>({
    key: getRowFetcherKey(tipId),
  });
  // Lo que ya había al empezar a escuchar es de un envío anterior.
  const [earlier] = useState(() => data);
  useEffect(() => {
    if (data === undefined || data === earlier) return;
    const outcome = withoutUnsent(data);
    if (outcome !== undefined) onAnswer(outcome);
  }, [data, earlier, onAnswer]);
  return null;
}
