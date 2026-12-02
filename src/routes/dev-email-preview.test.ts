import { afterEach, describe, expect, it, vi } from "vitest";

import { stubAppEnv } from "~/testing/stub-app-env";

afterEach(() => {
  vi.unstubAllEnvs();
});

function buildArgs<Args>(query: string): Args {
  return {
    request: new Request(`http://localhost/dev/correos/vista${query}`),
  } as unknown as Args;
}

const NOT_FOUND = expect.objectContaining({ init: { status: 404 } });

describe("muestra de correos: vista de un correo", () => {
  it("responde el HTML del correo en el idioma pedido", async () => {
    const { loader } = await import("./dev-email-preview");

    const response = loader(buildArgs("?plantilla=sample&idioma=en"));

    expect(response.headers.get("Content-Type")).toBe(
      "text/html; charset=utf-8",
    );
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    await expect(response.text()).resolves.toContain('<html lang="en">');
  });

  it.each([
    "",
    "?plantilla=otra&idioma=es",
    "?plantilla=sample&idioma=fr",
    "?plantilla=sample&idioma=es&franja=verde",
    "?plantilla=toString&idioma=es",
  ])("%j responde 404", async (query) => {
    const { loader } = await import("./dev-email-preview");

    expect(() => loader(buildArgs(query))).toThrow(NOT_FOUND);
  });

  it("en producción responde 404", async () => {
    vi.resetModules();
    stubAppEnv("production");
    const { loader } = await import("./dev-email-preview");

    expect(() => loader(buildArgs("?plantilla=sample&idioma=es"))).toThrow(
      NOT_FOUND,
    );
  });
});
