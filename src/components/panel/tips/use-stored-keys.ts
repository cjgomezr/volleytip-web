import { useEffect, useRef, type RefObject } from "react";

import {
  tipTextField,
  type TipTextPart,
  type TipTexts,
} from "~/lib/admin/tip-editor";

/** Las claves de un idioma, en el orden de sus campos. */
export const TIP_KEY_PARTS: readonly TipTextPart[] = ["key1", "key2", "key3"];

interface StoredKeysInput {
  readonly code: string;
  /** Lo guardado en ese idioma. */
  readonly stored: TipTexts | undefined;
  /** Lo que llevaba el último envío del formulario, si hubo uno. */
  readonly submitted: FormData | null;
}

/**
 * La base guarda las claves seguidas: al quitar o saltarse una, las demás
 * cambian de campo. Cuando lo guardado cambia, cada campo que sigue como se
 * envió vuelve a mostrarlo, sin perder el foco. Eso cubre todo envío propio
 * porque las claves no se pueden editar mientras se guarda: una clave escrita
 * a mitad de envío quedaría en un campo que ya es de otra, y el siguiente
 * guardado la duplicaría o borraría la vecina. Devuelve la referencia del
 * elemento que contiene los campos.
 */
export function useStoredKeys({
  code,
  stored,
  submitted,
}: StoredKeysInput): RefObject<HTMLDivElement | null> {
  const container = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify(
    TIP_KEY_PARTS.map((part) => stored?.[part] ?? ""),
  );
  // Al montar no se toca nada: se perdería lo escrito antes de hidratar.
  const seen = useRef(signature);
  useEffect(() => {
    if (seen.current === signature) return;
    seen.current = signature;
    const keys = JSON.parse(signature) as string[];
    for (const [index, part] of TIP_KEY_PARTS.entries()) {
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
