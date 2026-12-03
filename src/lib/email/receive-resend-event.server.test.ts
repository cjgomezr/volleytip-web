import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

import {
  buildResendEvent,
  buildSignedRequest,
  EVENT_TIME,
  OTHER_ENVIRONMENT_SECRET,
  signResendBody,
  TEST_WEBHOOK_SECRET,
  WEBHOOK_URL,
} from "~/testing/signed-resend-event";

import type { DeliveryEvents } from "./delivery-events.server";
import { receiveResendEvent } from "./receive-resend-event.server";

const EVENT = buildResendEvent("email.delivered", "re-1");
const SIX_MINUTES_MS = 6 * 60 * 1000;

function buildDependencies(secret: string | null = TEST_WEBHOOK_SECRET): {
  secret: string | null;
  events: { record: Mock<DeliveryEvents["record"]> };
} {
  const record = vi.fn<DeliveryEvents["record"]>().mockResolvedValue("applied");
  return { secret, events: { record } };
}

async function receive(
  request: Request,
  dependencies = buildDependencies(),
): Promise<{ status: number; record: Mock<DeliveryEvents["record"]> }> {
  const response = await receiveResendEvent(request, dependencies);
  return { status: response.status, record: dependencies.events.record };
}

function postRaw(body: string, headers: HeadersInit): Request {
  return new Request(WEBHOOK_URL, { method: "POST", headers, body });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("avisos de Resend: firma", () => {
  it.each(["svix-id", "svix-timestamp", "svix-signature"])(
    "sin la cabecera %s responde 401 y no cambia nada",
    async (header) => {
      const body = JSON.stringify(EVENT);
      const headers = new Headers(signResendBody(body));
      headers.delete(header);

      const { status, record } = await receive(postRaw(body, headers));

      expect(status).toBe(401);
      expect(record).not.toHaveBeenCalled();
    },
  );

  it("con una firma inválida responde 401 y no cambia nada", async () => {
    const body = JSON.stringify(EVENT);
    const headers = { ...signResendBody(body), "svix-signature": "v1,bm8=" };

    const { status, record } = await receive(postRaw(body, headers));

    expect(status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it("rechaza un cuerpo cambiado después de firmado", async () => {
    const headers = signResendBody(JSON.stringify(EVENT));
    const body = JSON.stringify(buildResendEvent("email.bounced", "re-1"));

    const { status, record } = await receive(postRaw(body, headers));

    expect(status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it("rechaza un aviso firmado hace más de cinco minutos", async () => {
    const signedAt = new Date(Date.now() - SIX_MINUTES_MS);

    const { status, record } = await receive(
      buildSignedRequest(EVENT, { signedAt }),
    );

    expect(status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it("rechaza el secreto de otro entorno", async () => {
    const { status, record } = await receive(
      buildSignedRequest(EVENT, { secret: OTHER_ENVIRONMENT_SECRET }),
    );

    expect(status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it("sin secreto configurado responde 503 para que Resend reintente", async () => {
    const { status, record } = await receive(
      buildSignedRequest(EVENT),
      buildDependencies(null),
    );

    expect(status).toBe(503);
    expect(record).not.toHaveBeenCalled();
  });
});

describe("avisos de Resend: límites y fallos de lectura", () => {
  it("responde 413 a un cuerpo enorme sin escribir nada", async () => {
    const body = "x".repeat(256 * 1024 + 1);

    const { status, record } = await receive(
      postRaw(body, signResendBody(body)),
    );

    expect(status).toBe(413);
    expect(record).not.toHaveBeenCalled();
  });

  it("un secreto mal pegado responde 500 y queda en el registro", async () => {
    const { status } = await receive(
      buildSignedRequest(EVENT),
      buildDependencies("whsec_A"),
    );

    expect(status).toBe(500);
    expect(console.error).toHaveBeenCalled();
  });

  it("deja en el registro por qué rechazó una firma, sin el secreto", async () => {
    await receive(
      buildSignedRequest(EVENT, {
        eventId: "msg_2",
        secret: OTHER_ENVIRONMENT_SECRET,
      }),
    );

    expect(console.warn).toHaveBeenCalledWith(
      "Aviso de Resend msg_2 rechazado: No matching signature found",
    );
  });
});

describe("avisos de Resend: lectura", () => {
  const bounce = {
    type: "Permanent",
    subType: "General",
    message: "no existe",
  };

  it.each([
    ["email.sent", "sent", {}, null],
    ["email.delivered", "delivered", {}, null],
    ["email.delivery_delayed", "delayed", {}, null],
    ["email.complained", "complained", {}, null],
    ["email.bounced", "bounced", { bounce }, "Permanent, General: no existe"],
    [
      "email.failed",
      "failed",
      { failed: { reason: "reached_daily_quota" } },
      "reached_daily_quota",
    ],
  ])("anota %s como %s", async (type, status, extra, reason) => {
    const request = buildSignedRequest(buildResendEvent(type, "re-1", extra), {
      eventId: "msg_1",
    });

    const result = await receive(request);

    expect(result.status).toBe(200);
    expect(result.record).toHaveBeenCalledWith({
      eventId: "msg_1",
      type,
      providerId: "re-1",
      status,
      occurredAt: new Date(EVENT_TIME),
      reason,
    });
  });

  it("corta un motivo largo sin partir un emoji", async () => {
    const kept = `${"a".repeat(999)}😀`;
    const event = buildResendEvent("email.failed", "re-1", {
      failed: { reason: `${kept}resto` },
    });

    const { record } = await receive(buildSignedRequest(event));

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ reason: kept }),
    );
  });

  it("responde 400 a un aviso firmado que no tiene la forma esperada", async () => {
    const { status, record } = await receive(
      buildSignedRequest({ type: "email.delivered", data: {} }),
    );

    expect(status).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });

  it("responde 400 a un cuerpo firmado que no es JSON", async () => {
    const body = "no es json";

    const { status } = await receive(postRaw(body, signResendBody(body)));

    expect(status).toBe(400);
  });

  it("responde 500 si la base no responde, para que Resend reintente", async () => {
    const dependencies = buildDependencies();
    dependencies.events.record.mockRejectedValue(new Error("sin base"));

    const { status } = await receive(buildSignedRequest(EVENT), dependencies);

    expect(status).toBe(500);
  });
});

describe("avisos de Resend: desconocidos", () => {
  it("deja en el registro el aviso de un correo desconocido", async () => {
    const dependencies = buildDependencies();
    dependencies.events.record.mockResolvedValue("unknown_email");

    const { status } = await receive(
      buildSignedRequest(EVENT, { eventId: "msg_9" }),
      dependencies,
    );

    expect(status).toBe(200);
    expect(console.warn).toHaveBeenCalledWith(
      "Aviso de Resend msg_9 (email.delivered) de un correo desconocido: re-1",
    );
  });

  it.each([
    "email.opened",
    "email.clicked",
    "email.received",
    "contact.created",
  ])("responde bien a %s y no escribe nada", async (type) => {
    const { status, record } = await receive(
      buildSignedRequest(buildResendEvent(type, "re-1")),
    );

    expect(status).toBe(200);
    expect(record).not.toHaveBeenCalled();
  });
});
