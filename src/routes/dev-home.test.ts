import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppEnvironment } from "~/lib/env.server";
import { stubAppEnv } from "~/testing/stub-app-env";

const NOT_FOUND_STATUS = 404;

async function loadDevHome(
  appEnv: AppEnvironment,
  path: string,
): Promise<unknown> {
  vi.resetModules();
  stubAppEnv(appEnv);
  const route = await import("./dev-home");
  const request = new Request(`https://volleytip.test${path}`);
  return route.loader({ request } as Parameters<typeof route.loader>[0]);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("home con tips: ruta de /dev/", () => {
  it.each([
    ["/dev/home", "es", "Saque flotado sin efecto"],
    ["/en/dev/home", "en", "Float serve with no spin"],
  ])("%s trae el último video y un fundamento en cero", async (...row) => {
    const [path, language, title] = row;

    await expect(loadDevHome("test", path)).resolves.toMatchObject({
      language,
      tips: { latest: { title }, counts: { block: 0 } },
    });
  });

  it("en producción responde 404", async () => {
    await expect(loadDevHome("production", "/dev/home")).rejects.toMatchObject({
      init: { status: NOT_FOUND_STATUS },
    });
  });
});
