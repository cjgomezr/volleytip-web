import { describe, expect, it } from "vitest";

import { syncEditedField } from "./field-sync";

const trim = (text: string): string => text.trim();

describe("syncEditedField", () => {
  it("trae lo guardado a un campo sin tocar y avanza la base", () => {
    expect(
      syncEditedField(trim, {
        visible: "Antes ",
        base: "Antes",
        stored: "Ahora",
        sent: undefined,
      }),
    ).toEqual({ visible: "Ahora", base: "Ahora" });
  });

  it("deja la base atrás si la persona escribió encima de un cambio ajeno", () => {
    expect(
      syncEditedField(trim, {
        visible: "Lo mío",
        base: "Antes",
        stored: "Lo ajeno",
        sent: undefined,
      }),
    ).toEqual({ visible: "Lo mío", base: "Antes" });
  });

  it("avanza la base cuando lo guardado es lo que ella envió", () => {
    expect(
      syncEditedField(trim, {
        visible: "Lo mío y algo más",
        base: "Antes",
        stored: "Lo mío",
        sent: " Lo mío",
      }),
    ).toEqual({ visible: "Lo mío y algo más", base: "Lo mío" });
  });
});
