import { useEffect, useRef, type RefObject } from "react";

interface SavedClassification {
  /** Lo guardado, o vacío. */
  readonly fundamental: string;
  readonly level: string;
  /** Lo que la persona eligió no se guardó y no se pisa. */
  readonly isKept: boolean;
}

function writeSelect(
  row: HTMLElement | null,
  name: string,
  value: string,
): void {
  const field = row?.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
  if (field) field.value = value;
}

/**
 * Los selectores de una fila no son controlados. Cuando lo guardado cambia sin
 * volver a montarlos (otra persona lo clasificó y la lista se volvió a pedir),
 * se ponen al día: si no, "Guardar" borraría ese cambio. Al montar no se
 * tocan: lo elegido antes de que la página responda se conserva.
 */
export function useSyncedSelectors(
  row: RefObject<HTMLElement | null>,
  { fundamental, level, isKept }: SavedClassification,
): void {
  const applied = useRef({ fundamental, level });
  useEffect(() => {
    const previous = applied.current;
    applied.current = { fundamental, level };
    if (isKept) return;
    if (previous.fundamental !== fundamental) {
      writeSelect(row.current, "fundamental", fundamental);
    }
    if (previous.level !== level) writeSelect(row.current, "level", level);
  }, [row, fundamental, level, isKept]);
}
