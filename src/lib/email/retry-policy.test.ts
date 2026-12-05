import { describe, expect, it } from "vitest";

import type { DeliveryFailure } from "./email-transport";
import { MAX_EMAIL_ATTEMPTS, planFailure } from "./retry-policy";

const NOW = new Date("2026-12-05T15:00:00.000Z");
const MINUTE_MS = 60_000;

function failure(overrides: Partial<DeliveryFailure> = {}): DeliveryFailure {
  return { ok: false, kind: "transient", error: "falló", ...overrides };
}

function minutesAfterNow(date: Date | null): number | null {
  return date === null ? null : (date.getTime() - NOW.getTime()) / MINUTE_MS;
}

describe("reintentos: clasificación", () => {
  it("una causa pasajera queda en cola con fecha y suma un intento", () => {
    const plan = planFailure(failure(), { attempts: 0, now: NOW });

    expect(plan).toMatchObject({ error: "falló", countsAttempt: true });
    expect(minutesAfterNow(plan.nextAttemptAt)).toBe(5);
  });

  it("una causa definitiva queda fallida de una vez", () => {
    const plan = planFailure(failure({ kind: "permanent" }), {
      attempts: 0,
      now: NOW,
    });

    expect(plan).toEqual({
      error: "falló",
      countsAttempt: true,
      nextAttemptAt: null,
    });
  });
});

describe("reintentos: espera", () => {
  it.each([
    [0, 5],
    [1, 15],
    [2, 60],
    [3, 240],
  ])("con %i intentos previos espera %i minutos", (attempts, minutes) => {
    const plan = planFailure(failure(), { attempts, now: NOW });

    expect(minutesAfterNow(plan.nextAttemptAt)).toBe(minutes);
  });

  it("al fallar por quinta vez ya no hay otro intento", () => {
    expect(MAX_EMAIL_ATTEMPTS).toBe(5);

    const plan = planFailure(failure(), { attempts: 4, now: NOW });

    expect(plan).toEqual({
      error: "falló",
      countsAttempt: true,
      nextAttemptAt: null,
    });
  });

  it.each([
    [3_600, 60],
    [10, 5],
  ])(
    "con retry-after de %i segundos espera %i minutos",
    (retryAfterSeconds, minutes) => {
      const plan = planFailure(failure({ retryAfterSeconds }), {
        attempts: 0,
        now: NOW,
      });

      expect(minutesAfterNow(plan.nextAttemptAt)).toBe(minutes);
    },
  );
});

describe("reintentos: cuota", () => {
  it.each([0, 4])(
    "con %i intentos espera al día siguiente sin gastar ninguno",
    (attempts) => {
      const plan = planFailure(
        failure({ kind: "quota", error: "se acabó la cuota" }),
        { attempts, now: NOW },
      );

      expect(plan).toEqual({
        error: "se acabó la cuota",
        countsAttempt: false,
        // La cuota de Resend vuelve a la medianoche UTC.
        nextAttemptAt: new Date("2026-12-06T00:05:00.000Z"),
      });
    },
  );
});
