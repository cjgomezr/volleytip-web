import { describe, expect, it } from "vitest";

import { parseSiteDateTimeInput, toSiteDateTimeInput } from "./format";

describe("fecha y hora de un campo, en la hora de Colombia", () => {
  it("escribe un instante en la hora de Colombia", () => {
    expect(toSiteDateTimeInput(new Date("2026-12-06T02:30:00Z"))).toBe(
      "2026-12-05T21:30",
    );
  });

  it("escribe la medianoche como cero horas", () => {
    expect(toSiteDateTimeInput(new Date("2026-12-05T05:00:00Z"))).toBe(
      "2026-12-05T00:00",
    );
  });

  it.each(["2026-12-05T10:00", "2026-12-05T10:00:00"])(
    "lee %s como hora de Colombia",
    (value) => {
      expect(parseSiteDateTimeInput(value)?.toISOString()).toBe(
        "2026-12-05T15:00:00.000Z",
      );
    },
  );

  it.each([
    "",
    "mañana",
    "2026-12-05",
    "2026-02-30T10:00",
    "2026-13-01T10:00",
    "2026-12-05T25:00",
    "2026-12-05T10:00Z",
  ])("rechaza %j", (value) => {
    expect(parseSiteDateTimeInput(value)).toBeNull();
  });
});
