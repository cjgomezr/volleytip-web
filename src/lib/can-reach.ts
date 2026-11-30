/**
 * Dice si el navegador logra pedir una dirección de otro sitio. Con `no-cors`
 * la respuesta no se puede leer, así que cualquiera que llegue cuenta: solo
 * falla lo que no llegó (bloqueado, sin red, dominio que no resuelve).
 */
export async function canReach(url: string): Promise<boolean> {
  try {
    await fetch(url, { mode: "no-cors" });
    return true;
  } catch {
    // El fallo es la respuesta: quien pregunta se la muestra a la persona.
    return false;
  }
}
