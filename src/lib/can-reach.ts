/** Cuánto se espera una respuesta antes de darla por perdida. */
export const REACH_TIMEOUT_MS = 10_000;

/**
 * Dice si el navegador logra pedir una dirección de otro sitio. Con `no-cors`
 * la respuesta no se puede leer, así que cualquiera que llegue cuenta: solo
 * falla lo que no llegó (bloqueado, sin red, dominio que no resuelve) o lo que
 * tardó demasiado.
 */
export async function canReach(url: string): Promise<boolean> {
  // `AbortSignal.timeout` no existe en iPhones algo viejos.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REACH_TIMEOUT_MS);
  try {
    await fetch(url, { mode: "no-cors", signal: controller.signal });
    return true;
  } catch {
    // El fallo es la respuesta: quien pregunta se la muestra a la persona.
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
