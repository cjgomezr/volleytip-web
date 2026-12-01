/** Dice si el foco quedó en ninguna parte útil: en la página o en un control
 * que se acaba de deshabilitar. */
export function hasLostFocus(): boolean {
  const focused = document.activeElement;
  return (
    focused === null ||
    focused === document.body ||
    focused.matches(":disabled")
  );
}
