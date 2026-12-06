import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_LANGUAGES } from "~/lib/i18n/active-languages";
import {
  createFakeEmailLog,
  type FakeEmailLog,
  type FakeEmailRow,
} from "~/testing/fake-email-log";

import type {
  DeliveryFailure,
  DeliveryResult,
  OutgoingEmail,
} from "./email-transport";
import { createResendTransport } from "./resend-transport.server";
import {
  sendEmail,
  type EmailDependencies,
  type EmailRequest,
} from "./send-email.server";
import {
  buildSampleMessage,
  EMAIL_TEMPLATE_NAMES,
  renderSampleEmail,
} from "./templates.server";

const SITE_ORIGIN = "https://sitio-de-prueba.volleytip.test";
const SENT_AT = new Date("2026-12-01T15:00:00.000Z");
const PROVIDER_ID = "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794";

const REQUEST: EmailRequest = {
  template: "sample",
  data: { name: "Ana" },
  to: "ana@volleytip.com",
  language: "es",
};

let log: FakeEmailLog;
let delivered: OutgoingEmail[];

function buildDependencies(
  overrides: Partial<EmailDependencies> = {},
): EmailDependencies {
  return {
    log,
    transport: {
      deliver(email): Promise<DeliveryResult> {
        delivered.push(email);
        return Promise.resolve({ ok: true, providerId: PROVIDER_ID });
      },
    },
    loadActiveLanguages: () => Promise.resolve(ALL_LANGUAGES),
    now: () => SENT_AT,
    siteOrigin: SITE_ORIGIN,
    ...overrides,
  };
}

function failingWith(
  error: string,
  kind: DeliveryFailure["kind"] = "permanent",
): EmailDependencies["transport"] {
  return { deliver: () => Promise.resolve({ ok: false, kind, error }) };
}

function onlyRow(): FakeEmailRow {
  const [row, ...extra] = log.rows();
  if (row === undefined || extra.length > 0) {
    throw new Error(`Se esperaba una fila y hay ${String(log.rows().length)}`);
  }
  return row;
}

beforeEach(() => {
  log = createFakeEmailLog();
  delivered = [];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("correo: envío", () => {
  it("crea la fila en cola antes de llamar al proveedor", async () => {
    const statusesAtDelivery: string[] = [];
    const dependencies = buildDependencies({
      transport: {
        deliver() {
          statusesAtDelivery.push(...log.rows().map(({ status }) => status));
          return Promise.resolve({ ok: true, providerId: PROVIDER_ID });
        },
      },
    });

    await sendEmail(REQUEST, dependencies);

    expect(statusesAtDelivery).toEqual(["queued"]);
  });

  it("deja la fila en enviado con el identificador y la fecha", async () => {
    const result = await sendEmail(REQUEST, buildDependencies());

    expect(onlyRow()).toMatchObject({
      status: "sent",
      providerId: PROVIDER_ID,
      sentAt: SENT_AT,
      attempts: 1,
      lastError: null,
    });
    expect(result).toEqual({
      ok: true,
      status: "sent",
      emailLogId: onlyRow().id,
    });
  });

  it("guarda la plantilla, los datos y a qué se refiere", async () => {
    const related = {
      entity: "message",
      id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    };

    await sendEmail({ ...REQUEST, related }, buildDependencies());

    expect(onlyRow().entry).toMatchObject({
      template: "sample",
      data: { name: "Ana" },
      to: "ana@volleytip.com",
      language: "es",
      related,
    });
  });

  it("sale desde VolleyTip con versión HTML y de texto", async () => {
    await sendEmail(REQUEST, buildDependencies());

    const [email] = delivered;
    expect(email).toMatchObject({
      from: "VolleyTip <team@volleytip.com>",
      to: "ana@volleytip.com",
      subject: "Correo de prueba de VolleyTip",
    });
    expect(email?.html).toContain("<p");
    expect(email?.html).toContain("Hola, Ana.");
    expect(email?.text).toContain("Hola, Ana.");
    expect(email?.text).not.toContain("<");
  });

  it("no envía y devuelve un fallo si no se puede crear la fila", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(log, "queue").mockRejectedValue(new Error("sin base"));

    const result = await sendEmail(REQUEST, buildDependencies());

    expect(result).toMatchObject({ ok: false, emailLogId: null });
    expect(delivered).toEqual([]);
  });

  it("avisa que salió aunque no pueda anotar el resultado", async () => {
    const report = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    vi.spyOn(log, "markSent").mockRejectedValue(new Error("sin base"));

    const result = await sendEmail(REQUEST, buildDependencies());

    expect(result).toMatchObject({ ok: true, status: "sent" });
    expect(report).toHaveBeenCalledOnce();
  });
});

describe("correo: fallo del proveedor", () => {
  it("devuelve el fallo aunque no pueda anotarlo, y la fila queda en cola", async () => {
    const report = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    vi.spyOn(log, "markFailed").mockRejectedValue(new Error("sin base"));
    const dependencies = buildDependencies({
      transport: failingWith("rechazado"),
    });

    const result = await sendEmail(REQUEST, dependencies);

    expect(result).toMatchObject({ ok: false, error: "rechazado" });
    expect(onlyRow().status).toBe("queued");
    expect(report).toHaveBeenCalledOnce();
  });

  it("un rechazo deja el error y un intento, y no lanza", async () => {
    const dependencies = buildDependencies({
      transport: failingWith("dirección rechazada"),
    });

    const result = await sendEmail(REQUEST, dependencies);

    expect(result).toEqual({
      ok: false,
      emailLogId: onlyRow().id,
      error: "dirección rechazada",
    });
    expect(onlyRow()).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "dirección rechazada",
      providerId: null,
      sentAt: null,
    });
  });

  it("un transporte que lanza también queda como fallo", async () => {
    const dependencies = buildDependencies({
      transport: { deliver: () => Promise.reject(new Error("se rompió")) },
    });

    const result = await sendEmail(REQUEST, dependencies);

    expect(result).toMatchObject({ ok: false });
    expect(onlyRow()).toMatchObject({ status: "queued", attempts: 1 });
    expect(onlyRow().lastError).toContain("se rompió");
  });

  it("si Resend no responde en 5 segundos corta y guarda el error", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("cortado", "AbortError"));
          });
        }),
    );
    const dependencies = buildDependencies({
      transport: createResendTransport("re_prueba"),
    });
    let isSettled = false;

    const pending = sendEmail(REQUEST, dependencies).finally(() => {
      isSettled = true;
    });
    await vi.advanceTimersByTimeAsync(4999);
    expect(isSettled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;

    expect(result).toMatchObject({ ok: false });
    expect(onlyRow()).toMatchObject({ status: "queued", attempts: 1 });
    expect(onlyRow().lastError).toContain("5 segundos");
  });
});

describe("reintentos: clasificación", () => {
  const KEYED_REQUEST = { ...REQUEST, idempotencyKey: "respuesta:2" };

  it("al enviar, una causa pasajera deja la fila en cola con su fecha", async () => {
    const dependencies = buildDependencies({
      transport: failingWith("sin red", "transient"),
    });

    const first = await sendEmail(KEYED_REQUEST, dependencies);
    const second = await sendEmail(KEYED_REQUEST, dependencies);

    expect(onlyRow()).toMatchObject({
      status: "queued",
      attempts: 1,
      nextAttemptAt: new Date(SENT_AT.getTime() + 5 * 60_000),
    });
    expect(first).toMatchObject({ ok: false, error: "sin red" });
    // Está en cola, pero repetir la llave no lo da por entregado.
    expect(second).toEqual(first);
  });

  it("al enviar, una causa definitiva deja la fila fallida", async () => {
    await sendEmail(
      REQUEST,
      buildDependencies({ transport: failingWith("dirección inválida") }),
    );

    expect(onlyRow()).toMatchObject({ status: "failed", nextAttemptAt: null });
  });
});

describe("correo: idempotencia", () => {
  const KEYED: EmailRequest = { ...REQUEST, idempotencyKey: "respuesta:1" };

  it("dos envíos con la misma llave dejan una fila y un correo", async () => {
    const dependencies = buildDependencies();

    const first = await sendEmail(KEYED, dependencies);
    const second = await sendEmail(KEYED, dependencies);

    expect(log.rows()).toHaveLength(1);
    expect(delivered).toHaveLength(1);
    expect(second).toEqual(first);
  });

  it("pedidos a la vez, el segundo responde que está en cola", async () => {
    const dependencies = buildDependencies();

    const results = await Promise.all([
      sendEmail(KEYED, dependencies),
      sendEmail(KEYED, dependencies),
    ]);

    expect(delivered).toHaveLength(1);
    expect(results.map((result) => result.ok && result.status)).toEqual([
      "sent",
      "queued",
    ]);
  });

  it.each([
    ["delivered", true],
    ["delayed", true],
    ["complained", true],
    ["bounced", false],
  ] as const)(
    "repetir la llave de un correo %s no lo reenvía (ok: %s)",
    async (status, isOk) => {
      await sendEmail(KEYED, buildDependencies());
      const { queue } = log;
      const afterWebhook: EmailDependencies["log"] = {
        ...log,
        queue: async (entry) => {
          const queued = await queue(entry);
          return { ...queued, record: { ...queued.record, status } };
        },
      };

      const result = await sendEmail(
        KEYED,
        buildDependencies({ log: afterWebhook }),
      );

      expect(result.ok).toBe(isOk);
      expect(delivered).toHaveLength(1);
    },
  );

  it("repetir una llave cuyo envío falló devuelve el fallo sin reenviar", async () => {
    await sendEmail(
      KEYED,
      buildDependencies({ transport: failingWith("rechazado") }),
    );

    const result = await sendEmail(KEYED, buildDependencies());

    expect(result).toMatchObject({ ok: false, error: "rechazado" });
    expect(delivered).toEqual([]);
    expect(onlyRow().attempts).toBe(1);
  });

  it.each([
    ["otro destinatario", { to: "juan@gmail.com" }],
    ["otra plantilla", { template: "otra" as "sample" }],
  ])(
    "una llave ya usada para %s es un fallo, no un envío",
    async (_case, changes) => {
      const report = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const dependencies = buildDependencies();
      await sendEmail(KEYED, dependencies);

      const result = await sendEmail({ ...KEYED, ...changes }, dependencies);

      expect(result).toMatchObject({ ok: false, emailLogId: null });
      expect(delivered).toHaveLength(1);
      expect(log.rows()).toHaveLength(1);
      expect(report).toHaveBeenCalledOnce();
      expect(String(report.mock.calls[0])).not.toContain("@");
    },
  );

  it("sin llave, cada pedido es un correo distinto", async () => {
    const dependencies = buildDependencies();

    await sendEmail(REQUEST, dependencies);
    await sendEmail(REQUEST, dependencies);

    expect(log.rows()).toHaveLength(2);
    expect(delivered).toHaveLength(2);
  });

  it("al proveedor le manda como llave el id de la fila", async () => {
    await sendEmail(KEYED, buildDependencies());

    expect(delivered[0]?.idempotencyKey).toBe(onlyRow().id);
  });
});

describe("correo: destinatario e idioma", () => {
  it("guarda y envía el correo en minúsculas y sin espacios", async () => {
    await sendEmail(
      { ...REQUEST, to: "  Ana@VolleyTip.COM " },
      buildDependencies(),
    );

    expect(onlyRow().entry.to).toBe("ana@volleytip.com");
    expect(delivered[0]?.to).toBe("ana@volleytip.com");
  });

  it("un idioma activo se respeta", async () => {
    await sendEmail({ ...REQUEST, language: "en" }, buildDependencies());

    expect(onlyRow().entry.language).toBe("en");
    expect(delivered[0]?.subject).toBe("VolleyTip test email");
    expect(delivered[0]?.html).toContain('lang="en"');
  });

  it.each([
    ["está apagado", "en"],
    ["el sitio no conoce", "fr"],
  ])(
    "un idioma que %s sale en español y así se registra",
    async (_case, language) => {
      const dependencies = buildDependencies({
        loadActiveLanguages: () => Promise.resolve(["es"]),
      });

      await sendEmail({ ...REQUEST, language }, dependencies);

      expect(onlyRow().entry.language).toBe("es");
      expect(delivered[0]?.subject).toBe("Correo de prueba de VolleyTip");
    },
  );
});

describe("correo: plantilla común", () => {
  it("si la plantilla no se puede armar, la fila queda fallida", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await sendEmail(
      { ...REQUEST, template: "sample", data: {} as never },
      buildDependencies(),
    );

    expect(result).toMatchObject({ ok: false });
    expect(onlyRow().status).toBe("failed");
    expect(delivered).toEqual([]);
  });

  it.each(EMAIL_TEMPLATE_NAMES)(
    "arma con el esqueleto el HTML y el texto de %s",
    async (name) => {
      const options = { language: "es", siteOrigin: SITE_ORIGIN } as const;

      await sendEmail(
        { ...REQUEST, ...buildSampleMessage(name) },
        buildDependencies(),
      );

      expect(delivered).toEqual([
        expect.objectContaining(renderSampleEmail(name, options)),
      ]);
      expect(delivered[0]?.html).toContain(`${SITE_ORIGIN}/brand/wordmark.png`);
    },
  );
});

describe("adjuntos: envío", () => {
  const ATTACHMENT = {
    filename: "guia.pdf",
    contentType: "application/pdf",
    content: Buffer.from("%PDF-"),
  };

  it("el correo lleva los archivos de la respuesta", async () => {
    const loadAttachments = vi.fn(() => Promise.resolve([ATTACHMENT]));

    await sendEmail(
      {
        ...REQUEST,
        template: "reply",
        data: { subject: "Re", body: "Hola", attachmentsOf: "r1" },
      },
      buildDependencies({ loadAttachments }),
    );

    expect(loadAttachments).toHaveBeenCalledExactlyOnceWith("r1");
    expect(delivered[0]?.attachments).toEqual([ATTACHMENT]);
  });
});
