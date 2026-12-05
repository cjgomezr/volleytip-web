import { afterEach, describe, expect, it, vi } from "vitest";

import type { DeliveryResult, OutgoingEmail } from "./email-transport";
import { createResendTransport } from "./resend-transport.server";

const EMAIL: OutgoingEmail = {
  from: "VolleyTip <team@volleytip.com>",
  to: "ana@volleytip.com",
  subject: "Asunto",
  html: "<p>Hola</p>",
  text: "Hola",
  idempotencyKey: "fila-1",
};

interface SentRequest {
  readonly url: string;
  readonly headers: Headers;
  readonly body: unknown;
}

/** Un Resend de mentira: sustituye `fetch` y anota lo que le piden. */
function simulateResend(answer: () => Response): SentRequest[] {
  const requests: SentRequest[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    requests.push({
      url,
      headers: new Headers(init.headers),
      body: JSON.parse(String(init.body)),
    });
    return Promise.resolve(answer());
  });
  return requests;
}

function deliver(): Promise<DeliveryResult> {
  return createResendTransport("re_prueba").deliver(EMAIL);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("transporte de Resend", () => {
  it("envía el correo con la llave y la cabecera Idempotency-Key", async () => {
    const requests = simulateResend(() => Response.json({ id: "abc" }));

    await deliver();

    const [request] = requests;
    expect(request?.url).toBe("https://api.resend.com/emails");
    expect(request?.headers.get("Authorization")).toBe("Bearer re_prueba");
    expect(request?.headers.get("Idempotency-Key")).toBe("fila-1");
    expect(request?.body).toMatchObject({
      from: "VolleyTip <team@volleytip.com>",
      to: "ana@volleytip.com",
      subject: "Asunto",
      html: "<p>Hola</p>",
      text: "Hola",
    });
  });

  it("devuelve el identificador de Resend", async () => {
    simulateResend(() => Response.json({ id: "abc" }));

    await expect(deliver()).resolves.toEqual({ ok: true, providerId: "abc" });
  });

  it("un rechazo devuelve el nombre, el estado y el mensaje del error", async () => {
    simulateResend(() =>
      Response.json(
        {
          name: "validation_error",
          statusCode: 403,
          message: "The domain is not verified",
        },
        { status: 403 },
      ),
    );

    const result = await deliver();

    expect(result).toEqual({
      ok: false,
      kind: "transient",
      error:
        "Resend rechazó el correo (validation_error, 403): The domain is not verified",
    });
  });

  it("sin red devuelve un fallo en vez de lanzar", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));

    const result = await deliver();

    expect(result).toMatchObject({ ok: false });
  });

  it("una respuesta sin identificador es un fallo", async () => {
    simulateResend(() => Response.json({}));

    const result = await deliver();

    expect(result).toMatchObject({ ok: false });
  });
});

describe("reintentos: clasificación de Resend", () => {
  function reject(
    status: number,
    name: string,
    headers: Record<string, string> = {},
  ): void {
    simulateResend(() =>
      Response.json(
        { name, statusCode: status, message: "detalle" },
        { status, headers },
      ),
    );
  }

  it.each([
    [429, "rate_limit_exceeded", "transient"],
    [500, "application_error", "transient"],
    [503, "service_unavailable", "transient"],
    [409, "concurrent_idempotent_requests", "transient"],
    // Es de configuración: una persona lo arregla y el correo sale.
    [401, "validation_error", "transient"],
    [400, "validation_error", "permanent"],
    [422, "validation_error", "permanent"],
    [422, "invalid_attachment", "permanent"],
    [409, "invalid_idempotent_request", "permanent"],
    [429, "daily_quota_exceeded", "quota"],
    [429, "monthly_quota_exceeded", "quota"],
  ])("un %i %s es %s", async (status, name, kind) => {
    reject(status, name);

    await expect(deliver()).resolves.toMatchObject({ ok: false, kind });
  });

  it("la cuota se nombra como causa", async () => {
    reject(429, "daily_quota_exceeded");

    const result = await deliver();

    expect(result).toHaveProperty("error", expect.stringMatching(/cuota/i));
  });

  it("pasa la espera que pide retry-after", async () => {
    reject(429, "rate_limit_exceeded", { "retry-after": "120" });

    await expect(deliver()).resolves.toMatchObject({ retryAfterSeconds: 120 });
  });

  it("sin red es pasajero", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));

    await expect(deliver()).resolves.toMatchObject({ kind: "transient" });
  });
});

describe("reintentos: clasificación de Resend", () => {
  function reject(
    status: number,
    name: string,
    headers: Record<string, string> = {},
  ): void {
    simulateResend(() =>
      Response.json(
        { name, statusCode: status, message: "detalle" },
        { status, headers },
      ),
    );
  }

  it.each([
    [429, "rate_limit_exceeded", "transient"],
    [500, "application_error", "transient"],
    [503, "service_unavailable", "transient"],
    [409, "concurrent_idempotent_requests", "transient"],
    // Es de configuración: una persona lo arregla y el correo sale.
    [401, "validation_error", "transient"],
    [400, "validation_error", "permanent"],
    [422, "validation_error", "permanent"],
    [422, "invalid_attachment", "permanent"],
    [409, "invalid_idempotent_request", "permanent"],
    [429, "daily_quota_exceeded", "quota"],
    [429, "monthly_quota_exceeded", "quota"],
  ])("un %i %s es %s", async (status, name, kind) => {
    reject(status, name);

    await expect(deliver()).resolves.toMatchObject({ ok: false, kind });
  });

  it("la cuota se nombra como causa", async () => {
    reject(429, "daily_quota_exceeded");

    const result = await deliver();

    expect(result).toHaveProperty("error", expect.stringMatching(/cuota/i));
  });

  it("pasa la espera que pide retry-after", async () => {
    reject(429, "rate_limit_exceeded", { "retry-after": "120" });

    await expect(deliver()).resolves.toMatchObject({ retryAfterSeconds: 120 });
  });

  it("sin red es pasajero", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));

    await expect(deliver()).resolves.toMatchObject({ kind: "transient" });
  });
});
