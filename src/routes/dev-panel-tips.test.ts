import { afterEach, describe, expect, it, vi } from "vitest";

import { stubAppEnv } from "~/testing/stub-app-env";

afterEach(() => {
  vi.unstubAllEnvs();
});

function buildArgs<Args>(query: string): Args {
  return {
    request: new Request(`http://localhost/dev/tips-panel${query}`),
  } as unknown as Args;
}

describe("muestra de los tips del panel", () => {
  it.each([
    ["", { screen: "list" }],
    ["?estado=vacia", { screen: "list", view: { rows: [] } }],
    ["?estado=sin-resultados", { screen: "list", view: { rows: [] } }],
    ["?estado=nuevo", { screen: "new" }],
    ["?estado=errores", { screen: "new", outcome: { status: "invalid" } }],
    ["?estado=borrador", { screen: "editor", view: { state: "draft" } }],
    [
      "?estado=editor-errores",
      { screen: "editor", outcome: { status: "invalid" } },
    ],
    ["?estado=publicado", { screen: "editor", view: { state: "published" } }],
    ["?estado=programado", { screen: "editor", view: { state: "scheduled" } }],
  ])("pinta el estado %j", async (query, expected) => {
    const { loader } = await import("./dev-panel-tips");

    expect(loader(buildArgs(query))).toMatchObject(expected);
  });

  it("un estado que no existe responde 404", async () => {
    const { loader } = await import("./dev-panel-tips");

    expect(() => loader(buildArgs("?estado=otro"))).toThrow(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });

  it("en producción responde 404", async () => {
    vi.resetModules();
    stubAppEnv("production");
    const { loader } = await import("./dev-panel-tips");

    expect(() => loader(buildArgs(""))).toThrow(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });
});
