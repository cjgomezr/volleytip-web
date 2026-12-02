import { describe, expect, it } from "vitest";

import { summarizePageSelection } from "./tip-import";

describe("importar de bunny: elegir la página", () => {
  it.each([
    [0, 5, "none"],
    [3, 5, "some"],
    [5, 5, "all"],
    [0, 0, "none"],
  ] as const)(
    "con %i de %i elegidos la casilla de la página está en %s",
    (picked, pickable, expected) => {
      expect(summarizePageSelection(picked, pickable)).toBe(expected);
    },
  );
});
