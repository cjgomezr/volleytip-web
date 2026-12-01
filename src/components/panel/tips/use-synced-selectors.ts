import { useEffect, useRef, type RefObject } from "react";

interface SavedClassification {
  /** Lo guardado, o vacío. */
  readonly fundamental: string;
  readonly level: string;
}

// Solo se cambia lo que la persona no ha tocado: si muestra otra cosa que lo
// guardado antes, es una elección suya.
function followStored(
  row: HTMLElement | null,
  name: string,
  { previous, next }: { previous: string; next: string },
): void {
  const field = row?.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
  if (field && field.value === previous) field.value = next;
}

/**
 * Los selectores de una fila no son controlados. Cuando lo guardado cambia sin
 * volver a montarlos (otra persona lo clasificó y la lista se volvió a pedir),
 * se ponen al día: si no, "Guardar" borraría ese cambio. Lo elegido sin
 * guardar, también mientras se envía, se queda. Al montar no se tocan.
 */
export function useSyncedSelectors(
  row: RefObject<HTMLElement | null>,
  { fundamental, level }: SavedClassification,
): void {
  const applied = useRef({ fundamental, level });
  useEffect(() => {
    const previous = applied.current;
    applied.current = { fundamental, level };
    followStored(row.current, "fundamental", {
      previous: previous.fundamental,
      next: fundamental,
    });
    followStored(row.current, "level", {
      previous: previous.level,
      next: level,
    });
  }, [row, fundamental, level]);
}
