import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppEnvironment } from "~/lib/env.server";
import { stubAppEnv } from "~/testing/stub-app-env";

const NOT_FOUND_STATUS = 404;

async function loadDevTip(
  appEnv: AppEnvironment,
  path: string,
): Promise<unknown> {
  vi.resetModules();
  stubAppEnv(appEnv);
  const route = await import("./dev-tip");
  const request = new Request(`https://volleytip.test${path}`);
  return route.loader({ request } as Parameters<typeof route.loader>[0]);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("página de un tip: ruta de /dev/", () => {
  it.each([
    ["/dev/tip", { orientation: "vertical", position: 3, promo: "social" }],
    ["/dev/tip?estado=horizontal", { orientation: "horizontal", promo: "app" }],
    [
      "/dev/tip?estado=sin-textos",
      { text: { achievement: null, keys: [], commonError: null } },
    ],
    ["/dev/tip?estado=primero", { position: 1, previousSlug: null }],
    ["/dev/tip?estado=ultimo", { position: 8, nextSlug: null }],
  ])("%s pinta su estado", async (path, tip) => {
    await expect(loadDevTip("test", path)).resolves.toMatchObject({ tip });
  });

  it("en inglés trae un relacionado que cayó al español", async () => {
    await expect(loadDevTip("test", "/en/dev/tip")).resolves.toMatchObject({
      language: "en",
      tip: {
        related: expect.arrayContaining([
          expect.objectContaining({ titleLanguage: "es" }),
        ]),
      },
    });
  });

  it.each([
    ["production", "/dev/tip"],
    ["test", "/dev/tip?estado=otro"],
    ["test", "/dev/tip?estado=constructor"],
  ] as const)("en %s, %s responde 404", async (appEnv, path) => {
    await expect(loadDevTip(appEnv, path)).rejects.toMatchObject({
      init: { status: NOT_FOUND_STATUS },
    });
  });
});
