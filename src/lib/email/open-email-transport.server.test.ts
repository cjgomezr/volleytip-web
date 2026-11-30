import { afterEach, describe, expect, it, vi } from "vitest";

import { buildTestServerEnv } from "~/testing/test-server-env";

import type { OutgoingEmail } from "./email-transport";
import { readLoggedEmails } from "./log-transport.server";
import { openEmailTransport } from "./open-email-transport.server";

const EMAIL: OutgoingEmail = {
  from: "VolleyTip <team@volleytip.com>",
  to: "ana@volleytip.com",
  subject: "Asunto",
  html: "<p>Hola</p>",
  text: "Hola",
  idempotencyKey: "fila-1",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("correo: transporte de pruebas", () => {
  it.each(["local", "test"] as const)(
    "en %s no llama a Resend y el contenido queda legible",
    async (appEnv) => {
      const network = vi.fn();
      vi.stubGlobal("fetch", network);
      const env = buildTestServerEnv({ appEnv });

      const result = await openEmailTransport(env).deliver(EMAIL);

      expect(network).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: true });
      expect(readLoggedEmails().at(-1)).toEqual(EMAIL);
    },
  );

  it.each(["staging", "production"] as const)(
    "en %s envía por Resend",
    async (appEnv) => {
      const network = vi.fn(() =>
        Promise.resolve(Response.json({ id: "abc" })),
      );
      vi.stubGlobal("fetch", network);
      const env = buildTestServerEnv({
        appEnv,
        emailDelivery: { transport: "resend", apiKey: "re_prueba" },
      });

      await openEmailTransport(env).deliver(EMAIL);

      expect(network).toHaveBeenCalledOnce();
    },
  );

  it("solo conserva los correos más recientes", async () => {
    const transport = openEmailTransport(buildTestServerEnv());

    for (let index = 0; index < 120; index += 1) {
      await transport.deliver({ ...EMAIL, subject: String(index) });
    }

    expect(readLoggedEmails()).toHaveLength(100);
    expect(readLoggedEmails().at(-1)?.subject).toBe("119");
  });
});
