import { useEffect, useRef, type RefObject } from "react";

import { tipTextField, type TipTexts } from "~/lib/admin/tip-editor";

const KEY_PARTS = ["key1", "key2", "key3"] as const;

interface StoredKeysInput {
  readonly code: string;
  /** Lo guardado en ese idioma. */
  readonly stored: TipTexts | undefined;
  /** Lo que llevaba el último envío del formulario, si hubo uno. */
  readonly submitted: FormData | null;
}

/**
 * La base guarda las claves seguidas: al quitar o saltarse una, las demás
 * cambian de campo. Un campo que la persona tocó conservaría lo suyo y el
 * siguiente guardado duplicaría o borraría claves. Cuando lo guardado cambia,
 * cada campo que sigue como se envió vuelve a mostrarlo, sin perder el foco.
 * Lo escrito después de enviar se queda. Devuelve la referencia del elemento
 * que contiene los campos.
 */
export function useStoredKeys({
  code,
  stored,
  submitted,
}: StoredKeysInput): RefObject<HTMLDivElement | null> {
  const container = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify(
    KEY_PARTS.map((part) => stored?.[part] ?? ""),
  );
  // Al montar no se toca nada: se perdería lo escrito antes de hidratar.
  const seen = useRef(signature);
  useEffect(() => {
    if (seen.current === signature) return;
    seen.current = signature;
    const keys = JSON.parse(signature) as string[];
    for (const [index, part] of KEY_PARTS.entries()) {
      const name = tipTextField(part, code);
      const field = container.current?.querySelector<HTMLInputElement>(
        `[name="${name}"]`,
      );
      if (field && field.value === submitted?.get(name)) {
        field.value = keys[index] ?? "";
      }
    }
  }, [code, signature, submitted]);
  return container;
}
