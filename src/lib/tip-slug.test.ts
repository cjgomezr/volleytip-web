import { describe, expect, it } from "vitest";

import { buildTipSlug } from "./tip-slug";

// La forma que exige la base (`tips_slug_check`).
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe("tips: slug", () => {
  it.each([
    ["Saque flotado", "saque-flotado"],
    ["Recepción básica: ¿cómo?", "recepcion-basica-como"],
    ["  Bloqueo /  en   PAREJAS  ", "bloqueo-en-parejas"],
    ["El año del niño", "el-ano-del-nino"],
    ["5-1 contra 6-2", "5-1-contra-6-2"],
    ["Pingüino".normalize("NFD"), "pinguino"],
  ])("de %j sale %j", (title, slug) => {
    expect(buildTipSlug(title)).toBe(slug);
  });

  it.each(["¡¿?!", "🏐🔥", "---", "中文"])(
    "de %j, sin letras ni números, sale un valor válido",
    (title) => {
      expect(buildTipSlug(title)).toBe("tip");
    },
  );

  it("un título que se estira al normalizarse no pasa del tope ni acaba en guion", () => {
    const slug = buildTipSlug("½ ".repeat(60));

    expect(slug).toMatch(SLUG_PATTERN);
    expect(slug.length).toBeLessThanOrEqual(120);
  });
});
