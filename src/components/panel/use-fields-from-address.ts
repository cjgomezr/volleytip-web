import { useEffect, useRef, type RefObject } from "react";
import { useLocation } from "react-router";

type Field = HTMLInputElement | HTMLSelectElement;

/**
 * Los campos de un formulario de filtros no son controlados. Cuando la
 * dirección cambia sin que la persona los toque ("Quitar filtros", atrás), se
 * ponen al día sin volver a montarlos: así el foco no se pierde al filtrar.
 * Al montar no se tocan: ya traen su valor, y lo escrito antes de que la
 * página responda a JavaScript se conserva.
 */
export function useFieldsFromAddress<Container extends HTMLElement>(
  /** El valor que dice la dirección, por nombre de campo. */
  values: Readonly<Record<string, string>>,
): RefObject<Container | null> {
  const container = useRef<Container>(null);
  const { search } = useLocation();
  const address = JSON.stringify([search, values]);
  const applied = useRef(address);
  useEffect(() => {
    if (applied.current === address) return;
    applied.current = address;
    for (const [name, value] of Object.entries(values)) {
      const field = container.current?.querySelector<Field>(`[name="${name}"]`);
      if (field) field.value = value;
    }
    // `address` resume `values`, que es un objeto nuevo en cada pintado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);
  return container;
}
