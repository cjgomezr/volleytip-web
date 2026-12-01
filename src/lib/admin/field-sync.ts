/** Un campo de un editor y su campo oculto, el que le dice al servidor qué
 * texto vio la persona. */
export interface FieldPair {
  readonly visible: string;
  readonly base: string;
}

export interface FieldState extends FieldPair {
  /** Lo que la base tiene ahora. */
  readonly stored: string;
  /** Lo que el último envío de esta persona llevaba en el campo. */
  readonly sent: string | undefined;
}

/**
 * Cómo quedan un campo y su base cuando lo guardado cambia. `clean` es la
 * limpieza con que el servidor guarda ese campo.
 *
 * La base solo avanza si la persona ya vio lo guardado o si es lo que ella
 * misma envió. Si escribió encima de un texto que otra persona cambió, la
 * base se queda atrás: así el servidor nota el choque en el siguiente guardado
 * en vez de pisar lo ajeno.
 */
export function syncEditedField(
  clean: (text: string) => string,
  { visible, base, stored, sent }: FieldState,
): FieldPair {
  const isUntouched = clean(visible) === clean(base);
  if (isUntouched) {
    const isAlreadyShown = clean(visible) === clean(stored);
    return { visible: isAlreadyShown ? visible : stored, base: stored };
  }
  const isOwnSave = sent !== undefined && clean(sent) === clean(stored);
  return { visible, base: isOwnSave ? stored : base };
}
