// La dirección pública de un tip sale de su título en español.

const MAX_SLUG_LENGTH = 120;
/** Para un título sin ninguna letra ni número que sirva en una dirección. */
const FALLBACK_SLUG = "tip";

/**
 * En minúsculas, sin tildes ni signos, con guiones: la forma que exige la
 * base (`tips_slug_check`). Que no choque con la de otro tip lo resuelve
 * `create_tip`.
 */
export function buildTipSlug(title: string): string {
  const words = title
    // Separa cada tilde de su letra y abre signos como `½`.
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  const slug = (words ?? [])
    .join("-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, "");
  return slug === "" ? FALLBACK_SLUG : slug;
}
