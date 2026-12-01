import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

import type { FieldPair, FieldState } from "~/lib/admin/field-sync";

type Field = HTMLInputElement | HTMLTextAreaElement;

type Texts<Name extends string> = Readonly<Record<Name, string>>;

interface BaseStore<Name extends string> {
  readonly read: () => Texts<Name>;
  readonly write: (next: Texts<Name>) => void;
  readonly subscribe: (onChange: () => void) => () => void;
}

// La base depende de lo que hay escrito en los campos, que React no conoce:
// vive fuera de él y React la pinta cuando cambia.
function createBaseStore<Name extends string>(
  initial: Texts<Name>,
): BaseStore<Name> {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    write: (next) => {
      current = next;
      listeners.forEach((notify) => notify());
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
}

function readSent(
  form: FormData | undefined,
  name: string,
): string | undefined {
  const value = form?.get(name);
  return typeof value === "string" ? value : undefined;
}

// Los textos, las funciones y la lista de campos tienen que ser estables entre
// pintados: el efecto corre cuando cambian.
interface SyncedFieldsInput<Name extends string> {
  readonly names: readonly Name[];
  /** El `name` del campo en el formulario. */
  readonly fieldName: (name: Name) => string;
  readonly sync: (name: Name, state: FieldState) => FieldPair;
  /** Lo guardado. */
  readonly stored: Texts<Name>;
  /** La base con la que nace la pantalla. */
  readonly initialBase: Texts<Name>;
  /** El envío en curso, si hay uno. */
  readonly submitted: FormData | undefined;
}

export interface SyncedFields<Name extends string> {
  /** Va en el elemento que contiene los campos. */
  readonly containerRef: RefObject<HTMLDivElement | null>;
  /** El texto que el servidor debe tomar como visto por esta persona. */
  readonly base: Texts<Name>;
}

/**
 * Cuando lo guardado cambia, pone al día los campos de un editor y la base que
 * le dice al servidor qué vio la persona (ver `syncEditedField`). Lo que ella
 * cambió se queda como está, con su foco.
 */
export function useSyncedFields<Name extends string>({
  names,
  fieldName,
  sync,
  stored,
  initialBase,
  submitted,
}: SyncedFieldsInput<Name>): SyncedFields<Name> {
  const containerRef = useRef<HTMLDivElement>(null);
  const [store] = useState(() => createBaseStore(initialBase));
  const base = useSyncExternalStore(store.subscribe, store.read, store.read);
  // Lo guardado llega cuando el envío ya terminó: hay que recordarlo.
  const lastSent = useRef<FormData | undefined>(undefined);
  useEffect(() => {
    if (submitted !== undefined) lastSent.current = submitted;
  }, [submitted]);
  useEffect(() => {
    const seen: Record<Name, string> = { ...store.read() };
    for (const name of names) {
      const inForm = fieldName(name);
      const field = containerRef.current?.querySelector<Field>(
        `[name="${inForm}"]`,
      );
      if (!field) continue;
      const synced = sync(name, {
        visible: field.value,
        base: seen[name],
        stored: stored[name],
        sent: readSent(lastSent.current, inForm),
      });
      // Escribir el mismo texto movería el cursor de quien está escribiendo.
      if (field.value !== synced.visible) field.value = synced.visible;
      seen[name] = synced.base;
    }
    if (names.some((name) => seen[name] !== store.read()[name])) {
      store.write(seen);
    }
  }, [names, fieldName, sync, stored, store]);
  return { containerRef, base };
}
