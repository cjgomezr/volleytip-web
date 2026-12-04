import { describe, expect, it } from "vitest";

import { PAGES } from "~/lib/i18n/pages";
import { isExemptFromMaintenance } from "~/lib/maintenance-mode.server";
import routes from "~/routes";

import { action, loader } from "./resend-webhook";

const PATH = "webhooks/resend";

describe("ruta de los avisos de Resend", () => {
  it("está declarada fuera de todo layout: sin sesión ni cáscara", () => {
    expect(routes.map((entry) => entry.path)).toContain(PATH);
  });

  it("no es una página del sitio, así que no entra al sitemap", () => {
    expect(JSON.stringify(PAGES)).not.toContain("webhooks");
  });

  it("sigue respondiendo en modo mantenimiento", () => {
    expect(isExemptFromMaintenance(`/${PATH}`)).toBe(true);
  });

  it("responde 405 a un GET y dice que solo acepta POST", () => {
    const response = loader();

    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it.each(["PUT", "PATCH", "DELETE"])("responde 405 a %s", async (method) => {
    const request = new Request(`http://localhost/${PATH}`, { method });

    const response = await action({ request } as Parameters<typeof action>[0]);

    expect(response.status).toBe(405);
  });
});
