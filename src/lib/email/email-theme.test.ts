import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { EMAIL_COLORS, readThemeColor } from "./email-theme";

const stylesheet = readFileSync(
  new URL("../../app.css", import.meta.url),
  "utf8",
);

describe("plantilla común: colores", () => {
  it("lee un color del tema de la hoja que recibe", () => {
    const css = "@theme {\n  --color-brand-night: #010203;\n}";

    expect(readThemeColor(css, "brand-night")).toBe("#010203");
  });

  it("falla con el nombre del token que el tema no tiene", () => {
    expect(() => readThemeColor("@theme {}", "brand-lime")).toThrow(
      /brand-lime/,
    );
  });

  it("toma cada color del tema de src/app.css", () => {
    const colors = Object.values(EMAIL_COLORS);

    expect(colors.length).toBeGreaterThan(0);
    for (const color of colors) {
      expect(stylesheet).toContain(`: ${color};`);
    }
    expect(EMAIL_COLORS.night).toBe(readThemeColor(stylesheet, "brand-night"));
  });
});
