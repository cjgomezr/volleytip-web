import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReplyOutcome } from "~/lib/admin/message-replies";
import type { MessageView } from "~/lib/admin/messages";
import type { SendEmailResult } from "~/lib/email/send-email.server";
import {
  panelMemberContext,
  panelSessionContext,
} from "~/lib/panel/panel-middleware.server";
import type { PanelMember } from "~/lib/panel/visitor.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import {
  SAMPLE_MESSAGE,
  type FakeMessageRow,
} from "~/testing/fake-messages-table";
import {
  ADMIN_PROFILE,
  buildSessionCookie,
  FAKE_USER_ID,
  stubSupabase,
  type FakeSupabase,
} from "~/testing/fake-supabase";

import { TEST_ENV } from "../../../tests/support/test-env";
import { loader as detailLoader } from "./message";
import { action } from "./message-reply";

const sendEmail = vi.hoisted(() => vi.fn());
vi.mock("~/lib/email/send-email.server", () => ({ sendEmail }));

const MEMBER: PanelMember = {
  id: FAKE_USER_ID,
  email: ADMIN_PROFILE.email,
  fullName: ADMIN_PROFILE.full_name,
  role: "admin",
};
const ID = SAMPLE_MESSAGE.id;
const REPLY_ID = "11111111-2222-4333-8444-555555555555";
const KEY = "99999999-2222-4333-8444-555555555555";
const EMAIL_LOG_ID = "22222222-2222-4333-8444-555555555555";
const SENT: SendEmailResult = {
  ok: true,
  status: "sent",
  emailLogId: EMAIL_LOG_ID,
};

interface RpcCall {
  readonly name: string;
  readonly body: Record<string, unknown>;
}

interface StubOptions {
  readonly message?: FakeMessageRow;
  readonly replies?: readonly unknown[];
  readonly templates?: readonly unknown[];
  /** La respuesta que ya tenía la llave. */
  readonly existing?: { readonly subject: string; readonly body: string };
  readonly createFailure?: { readonly code: string; readonly message: string };
}

interface Stub extends FakeSupabase {
  readonly rpcCalls: RpcCall[];
  readonly templateReads: string[];
}

function stub({
  message = SAMPLE_MESSAGE,
  replies = [],
  templates = [],
  existing,
  createFailure,
}: StubOptions = {}): Stub {
  const supabase = stubSupabase({ messages: [message] });
  const fallback = globalThis.fetch;
  const rpcCalls: RpcCall[] = [];
  const templateReads: string[] = [];

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/rest/v1/message_replies") {
      return Response.json(replies);
    }
    if (url.pathname === "/rest/v1/reply_templates") {
      templateReads.push(url.search);
      return Response.json(templates);
    }
    if (!url.pathname.startsWith("/rest/v1/rpc/")) return fallback(request);
    const name = url.pathname.replace("/rest/v1/rpc/", "");
    const body = (await request.json()) as Record<string, unknown>;
    rpcCalls.push({ name, body });
    if (name !== "create_message_reply") return Response.json(null);
    if (createFailure) {
      return Response.json(createFailure, { status: 400 });
    }
    return Response.json({
      id: REPLY_ID,
      message_id: ID,
      subject: existing?.subject ?? body.p_subject,
      body: existing?.body ?? body.p_body,
      attachments: [],
      is_new: existing === undefined,
    });
  }

  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      answer(new Request(input, init)),
  );
  return { ...supabase, rpcCalls, templateReads };
}

function buildArgs<Args>(fields?: Record<string, string>): Args {
  const request = new Request(`http://localhost/admin/mensajes/${ID}`, {
    method: fields === undefined ? "GET" : "POST",
    headers: { Cookie: buildSessionCookie(TEST_ENV.SUPABASE_URL) },
    ...(fields === undefined ? {} : { body: new URLSearchParams(fields) }),
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  context.set(panelMemberContext, MEMBER);
  return { request, context, params: { messageId: ID } } as unknown as Args;
}

const VALID = {
  subject: "Re: tu pedido",
  body: "Hola.\r\nYa salió.",
  key: KEY,
};

interface Submitted {
  readonly outcome: ReplyOutcome;
  readonly status: number;
}

async function submit(
  fields: Record<string, string> = VALID,
): Promise<Submitted> {
  const result: unknown = await action(buildArgs(fields));
  const { data, init } = result as {
    data: ReplyOutcome;
    init: ResponseInit | null;
  };
  return { outcome: data, status: init?.status ?? 200 };
}

function view(): Promise<MessageView> {
  return detailLoader(buildArgs());
}

function callsTo(api: Stub, name: string): readonly RpcCall[] {
  return api.rpcCalls.filter((call) => call.name === name);
}

beforeEach(() => {
  sendEmail.mockReset();
  sendEmail.mockResolvedValue(SENT);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("respuesta: formulario", () => {
  it("propone el asunto con Re: y el motivo", async () => {
    stub();

    expect((await view()).replyForm.subject).toBe("Re: Un pedido");
  });

  it("lo propone en el idioma del mensaje, no en el del panel", async () => {
    stub({ message: { ...SAMPLE_MESSAGE, locale: "en" } });

    expect((await view()).replyForm.subject).toBe("Re: An order");
  });

  it("pide solo las plantillas activas del idioma del mensaje", async () => {
    const api = stub({ message: { ...SAMPLE_MESSAGE, locale: "en" } });

    await view();

    expect(api.templateReads).toHaveLength(1);
    expect(api.templateReads[0]).toContain("locale=eq.en");
    expect(api.templateReads[0]).toContain("is_active=eq.true");
  });

  it("entrega cada plantilla con el nombre ya puesto", async () => {
    stub({
      templates: [
        {
          id: "t1",
          name: "Camps",
          subject: "Hola {nombre}",
          body: "{nombre}:",
        },
      ],
    });

    expect((await view()).replyForm.templates).toEqual([
      {
        id: "t1",
        name: "Camps",
        subject: "Hola Laura Restrepo",
        body: "Laura Restrepo:",
      },
    ]);
  });

  it("da una llave de envío distinta cada vez", async () => {
    stub();

    const first = (await view()).replyForm.submissionKey;

    expect((await view()).replyForm.submissionKey).not.toBe(first);
  });
});

describe("respuesta: envío", () => {
  it("guarda la respuesta con el texto y su llave", async () => {
    const api = stub();

    await submit();

    expect(callsTo(api, "create_message_reply")[0]?.body).toEqual({
      p_message_id: ID,
      p_submission_key: KEY,
      p_subject: "Re: tu pedido",
      p_body: "Hola.\nYa salió.",
    });
  });

  it("envía con la plantilla común, en el idioma del mensaje", async () => {
    stub({ message: { ...SAMPLE_MESSAGE, locale: "en" } });

    await submit();

    expect(sendEmail).toHaveBeenCalledExactlyOnceWith({
      template: "reply",
      data: { subject: "Re: tu pedido", body: "Hola.\nYa salió." },
      to: SAMPLE_MESSAGE.email,
      language: "en",
      idempotencyKey: `message-reply:${REPLY_ID}`,
      related: { entity: "message", id: ID },
    });
  });

  it("anota que salió, que es lo que pasa el mensaje a respondido", async () => {
    const api = stub();

    const { outcome, status } = await submit();

    expect(status).toBe(200);
    expect(outcome.status).toBe("sent");
    expect(callsTo(api, "settle_message_reply")[0]?.body).toEqual({
      p_reply_id: REPLY_ID,
      p_status: "sent",
      p_email_log_id: EMAIL_LOG_ID,
    });
  });

  it("no da por enviado un correo que sigue en cola", async () => {
    const api = stub();
    sendEmail.mockResolvedValue({ ...SENT, status: "queued" });

    const { outcome } = await submit();

    expect(outcome.status).toBe("pending");
    expect(callsTo(api, "settle_message_reply")).toHaveLength(0);
  });
});

describe("respuesta: fallo del envío", () => {
  it("la deja no enviada con su error", async () => {
    const api = stub();
    sendEmail.mockResolvedValue({
      ok: false,
      emailLogId: EMAIL_LOG_ID,
      error: "Resend no respondió",
    });

    const { outcome } = await submit();

    expect(outcome.status).toBe("unsent");
    expect(callsTo(api, "settle_message_reply")[0]?.body).toEqual({
      p_reply_id: REPLY_ID,
      p_status: "unsent",
      p_email_log_id: EMAIL_LOG_ID,
      p_error: "Resend no respondió",
    });
    expect(api.messageWrites).toHaveLength(0);
  });

  it("también cuando el envío lanza", async () => {
    const api = stub();
    sendEmail.mockRejectedValue(new Error("sin base"));

    const { outcome } = await submit();

    expect(outcome.status).toBe("unsent");
    expect(callsTo(api, "settle_message_reply")[0]?.body).toMatchObject({
      p_status: "unsent",
      p_error: "sin base",
    });
  });
});

describe("respuesta: validación", () => {
  it.each([
    ["subject", "   ", "required"],
    ["body", " \n ", "required"],
    ["body", "a".repeat(5001), "tooLong"],
    ["subject", "a".repeat(151), "tooLong"],
  ] as const)(
    "rechaza %s inválido y conserva lo escrito",
    async (field, text, error) => {
      const api = stub();

      const { outcome, status } = await submit({ ...VALID, [field]: text });

      expect(status).toBe(400);
      expect(outcome).toMatchObject({
        status: "invalid",
        fieldErrors: { [field]: error },
        values: { ...VALID, [field]: text },
      });
      expect(api.rpcCalls).toHaveLength(0);
      expect(sendEmail).not.toHaveBeenCalled();
      expect(api.auditRows).toHaveLength(0);
    },
  );

  it("acepta un cuerpo de 5.000 caracteres", async () => {
    stub();

    const { outcome } = await submit({ ...VALID, body: "a".repeat(5000) });

    expect(outcome.status).toBe("sent");
  });

  it("rechaza un envío sin su llave", async () => {
    stub();

    const { outcome } = await submit({ ...VALID, key: "x" });

    expect(outcome).toMatchObject({
      status: "invalid",
      formError: "malformed",
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("respuesta: doble envío", () => {
  it("con la misma llave pide el mismo correo, con lo guardado", async () => {
    stub({ existing: { subject: VALID.subject, body: "Hola.\nYa salió." } });

    await submit();

    expect(sendEmail.mock.calls[0]?.[0]).toMatchObject({
      idempotencyKey: `message-reply:${REPLY_ID}`,
    });
  });

  it("no repite la entrada de la bitácora", async () => {
    const api = stub({
      existing: { subject: VALID.subject, body: "Hola.\nYa salió." },
    });

    await submit();

    expect(api.auditRows).toHaveLength(0);
  });

  it("con la misma llave y otro texto no envía y lo conserva", async () => {
    stub({ existing: { subject: VALID.subject, body: "Lo de antes" } });

    const { outcome } = await submit();

    expect(outcome).toMatchObject({ status: "invalid", formError: "stale" });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("respuesta: bitácora", () => {
  it("guarda quién y qué mensaje, sin asunto ni cuerpo", async () => {
    const api = stub();

    await submit();

    expect(api.auditRows).toHaveLength(1);
    expect(api.auditRows[0]).toMatchObject({
      actor_id: FAKE_USER_ID,
      action: "message.reply",
      entity: "message",
      entity_id: ID,
    });
    const text = JSON.stringify(api.auditRows[0]);
    expect(text).not.toContain("tu pedido");
    expect(text).not.toContain("Ya salió");
  });
});

describe("respuesta: archivado", () => {
  it("rechaza responder y no envía", async () => {
    stub({
      createFailure: {
        code: "23514",
        message: "message_replies_archived_check: mensaje archivado",
      },
    });

    const { outcome, status } = await submit();

    expect(status).toBe(400);
    expect(outcome).toMatchObject({ status: "invalid", formError: "archived" });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("respuesta: estado de entrega y rebote", () => {
  const row = {
    id: REPLY_ID,
    subject: "Re: Un pedido",
    body: "Hola",
    status: "sent",
    error: null,
    created_at: "2026-11-27T15:30:00Z",
    author: { full_name: "Camilo", email: "camilo@prueba.volleytip.test" },
    email: { status: "sent", next_attempt_at: null },
    attachments: [],
  };

  it.each([
    ["sent", "sent", "sent"],
    ["sent", "delayed", "sent"],
    ["sent", "delivered", "delivered"],
    ["sent", "complained", "delivered"],
    ["bounced", "bounced", "bounced"],
    ["unsent", "failed", "unsent"],
  ])(
    "la respuesta %s con el correo %s se ve %s",
    async (status, emailStatus, delivery) => {
      stub({
        replies: [
          {
            ...row,
            status,
            email: { status: emailStatus, next_attempt_at: null },
          },
        ],
      });

      expect((await view()).replies[0]?.delivery).toBe(delivery);
    },
  );

  it("sin fila de correo muestra lo que quedó en la respuesta", async () => {
    stub({ replies: [{ ...row, email: null }] });

    expect((await view()).replies[0]).toMatchObject({
      delivery: "sent",
      author: "Camilo",
      dateTime: row.created_at,
    });
  });

  it("dice si una no enviada se va a reintentar sola", async () => {
    stub({
      replies: [
        {
          ...row,
          status: "unsent",
          error: "Sin respuesta",
          email: {
            status: "queued",
            next_attempt_at: "2026-11-27T15:35:00Z",
          },
        },
      ],
    });

    expect((await view()).replies[0]).toMatchObject({
      delivery: "unsent",
      error: "Sin respuesta",
      willRetry: true,
    });
  });
});

describe("respuesta: dos admins a la vez", () => {
  it("con llaves distintas salen las dos", async () => {
    stub();

    await submit();
    await submit({ ...VALID, key: "88888888-2222-4333-8444-555555555555" });

    expect(sendEmail).toHaveBeenCalledTimes(2);
  });
});

describe("respuesta: llave de otro mensaje", () => {
  it("la rechaza y no envía", async () => {
    stub({
      createFailure: {
        code: "23514",
        message: "message_replies_foreign_key_check: llave de otro mensaje",
      },
    });

    const { outcome } = await submit();

    expect(outcome).toMatchObject({
      status: "invalid",
      formError: "malformed",
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
