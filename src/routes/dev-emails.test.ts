import { afterEach, describe, expect, it, vi } from "vitest";

import { stubAppEnv } from "~/testing/stub-app-env";

afterEach(() => {
  vi.unstubAllEnvs();
});

function buildArgs<Args>(path: string): Args {
  return {
    request: new Request(`http://localhost${path}`),
  } as unknown as Args;
}

const NOT_FOUND = expect.objectContaining({ init: { status: 404 } });

describe("muestra de correos", () => {
  it("lista las plantillas registradas en los dos idiomas", async () => {
    const { loader } = await import("./dev-emails");
    const { EMAIL_TEMPLATE_NAMES } =
      await import("~/lib/email/templates.server");

    const data = loader(buildArgs("/dev/correos"));

    expect(data.templates.map(({ template }) => template)).toEqual(
      EMAIL_TEMPLATE_NAMES,
    );
    expect(data.templates[0]?.samples.map(({ language }) => language)).toEqual([
      "es",
      "en",
    ]);
    expect(data.band).toBeNull();
  });

  it("pinta la franja que pide la dirección", async () => {
    const { loader } = await import("./dev-emails");

    expect(loader(buildArgs("/dev/correos?franja=noche")).band).toBe("night");
  });

  it("una franja que no existe responde 404", async () => {
    const { loader } = await import("./dev-emails");

    expect(() => loader(buildArgs("/dev/correos?franja=verde"))).toThrow(
      NOT_FOUND,
    );
  });

  it("en producción responde 404", async () => {
    vi.resetModules();
    stubAppEnv("production");
    const { loader } = await import("./dev-emails");

    expect(() => loader(buildArgs("/dev/correos"))).toThrow(NOT_FOUND);
  });
});
