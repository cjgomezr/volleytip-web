import { useEffect, useRef, type RefObject } from "react";

import { tipTextField, type TipTexts } from "~/lib/admin/tip-editor";

const KEY_PARTS = ["key1", "key2", "key3"] as const;

/**
 * La base guarda las claves seguidas: al quitar o saltarse una, las demás
 * cambian de campo. Un campo que la persona tocó conservaría lo suyo y el
 * siguiente guardado duplicaría o borraría claves. Cuando lo guardado cambia,
 * los tres vuelven a mostrarlo, sin perder el foco. Devuelve la referencia
 * del elemento que los contiene.
 */
export function useStoredKeys(
  code: string,
  stored: TipTexts | undefined,
): RefObject<HTMLDivElement | null> {
  const container = useRef<HTMLDivElement>(null);
  const [key1 = "", key2 = "", key3 = ""] = KEY_PARTS.map(
    (part) => stored?.[part],
  );
  const signature = JSON.stringify([key1, key2, key3]);
  // Al montar no se toca nada: se perdería lo escrito antes de hidratar.
  const seen = useRef(signature);
  useEffect(() => {
    if (seen.current === signature) return;
    seen.current = signature;
    const keys = JSON.parse(signature) as string[];
    for (const [index, part] of KEY_PARTS.entries()) {
      const field = container.current?.querySelector<HTMLInputElement>(
        `[name="${tipTextField(part, code)}"]`,
      );
      if (field) field.value = keys[index] ?? "";
    }
  }, [code, signature]);
  return container;
}
