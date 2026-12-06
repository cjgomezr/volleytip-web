import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReplyOutcome } from "~/lib/admin/message-replies";
import type { SendEmailResult } from "~/lib/email/send-email.server";
import {
  panelMemberContext,
  panelSessionContext,
} from "~/lib/panel/panel-middleware.server";
import { MAX_REPLY_REQUEST_BYTES } from "~/lib/panel/reply-request.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import { EXECUTABLE_BYTES, PDF_BYTES } from "~/testing/attachment-bytes";
import { SAMPLE_MESSAGE } from "~/testing/fake-messages-table";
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

const ID = SAMPLE_MESSAGE.id;
const REPLY_ID = "11111111-2222-4333-8444-555555555555";
const KEY = "99999999-2222-4333-8444-555555555555";
const SENT: SendEmailResult = {
  ok: true,
  status: "sent",
  emailLogId: "22222222-2222-4333-8444-555555555555",
};
const OBJECTS = "/storage/v1/object/message-attachments";

interface StubOptions {
  /** Cuál subida falla, desde 1. */
  readonly failingUpload?: number;
  readonly existing?: readonly {
    readonly original_name: string;
    readonly size_bytes: number;
  }[];
  readonly replies?: readonly unknown[];
  /** Cómo falla guardar la respuesta: con código de la base o sin red. */
  readonly saveFailure?: "database" | "archived" | "network";
}

interface Stub extends FakeSupabase {
  readonly uploads: string[];
  readonly removed: string[];
  readonly created: Record<string, unknown>[];
}

function stub({
  failingUpload,
  existing,
  replies = [],
  saveFailure,
}: StubOptions = {}): Stub {
  const supabase = stubSupabase({ messages: [SAMPLE_MESSAGE] });
  const fallback = globalThis.fetch;
  const uploads: string[] = [];
  const removed: string[] = [];
  const created: Record<string, unknown>[] = [];

  async function answer(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === OBJECTS && request.method === "DELETE") {
      const { prefixes } = (await request.json()) as { prefixes: string[] };
      removed.push(...prefixes);
      return Response.json([]);
    }
    if (pathname.startsWith(`${OBJECTS}/`)) {
      if (uploads.length + 1 === failingUpload) {
        return Response.json({ message: "sin espacio" }, { status: 500 });
      }
      uploads.push(decodeURIComponent(pathname.slice(OBJECTS.length + 1)));
      return Response.json({ Key: pathname });
    }
    if (pathname === "/rest/v1/message_replies") return Response.json(replies);
    if (pathname === "/rest/v1/reply_templates") return Response.json([]);
    if (!pathname.startsWith("/rest/v1/rpc/")) return fallback(request);
    if (!pathname.endsWith("create_message_reply")) return Response.json(null);
    const body = (await request.json()) as Record<string, unknown>;
    created.push(body);
    if (saveFailure === "network") throw new TypeError("fetch failed");
    if (saveFailure !== undefined) {
      const message =
        saveFailure === "archived"
          ? "message_replies_archived_check"
          : "otra cosa";
      return Response.json({ code: "23514", message }, { status: 400 });
    }
    const attachments = (body.p_attachments ?? []) as {
      original_name: string;
      size_bytes: number;
    }[];
    return Response.json({
      id: REPLY_ID,
      message_id: ID,
      subject: body.p_subject,
      body: body.p_body,
      attachments:
        existing ??
        attachments.map(({ original_name, size_bytes }) => ({
          original_name,
          size_bytes,
        })),
      is_new: existing === undefined,
    });
  }

  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      answer(new Request(input, init)),
  );
  return { ...supabase, uploads, removed, created };
}

function buildArgs<Args>(body?: FormData): Args {
  const request = new Request(`http://localhost/admin/mensajes/${ID}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Cookie: buildSessionCookie(TEST_ENV.SUPABASE_URL) },
    ...(body && { body }),
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  context.set(panelMemberContext, {
    id: FAKE_USER_ID,
    email: ADMIN_PROFILE.email,
    fullName: ADMIN_PROFILE.full_name,
    role: "admin",
  });
  return { request, context, params: { messageId: ID } } as unknown as Args;
}

function pdf(name: string): File {
  return new File([PDF_BYTES], name, { type: "application/pdf" });
}

async function submit(
  ...files: readonly File[]
): Promise<{ outcome: ReplyOutcome; status: number }> {
  const form = new FormData();
  form.set("key", KEY);
  form.set("subject", "Re: tu camp");
  form.set("body", "Va el PDF.");
  for (const file of files) form.append("attachments", file);
  const result: unknown = await action(buildArgs(form));
  const { data, init } = result as {
    data: ReplyOutcome;
    init: ResponseInit | null;
  };
  return { outcome: data, status: init?.status ?? 200 };
}

const KEPT_TEXT = { subject: "Re: tu camp", body: "Va el PDF." };

beforeEach(() => {
  sendEmail.mockReset();
  sendEmail.mockResolvedValue(SENT);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("adjuntos: envío", () => {
  it("los guarda con nombre limpio y conserva el original", async () => {
    const api = stub();

    const { outcome } = await submit(pdf("Guía del camp.pdf"), pdf("b.pdf"));

    expect(outcome.status).toBe("sent");
    expect(api.uploads).toHaveLength(2);
    expect(api.uploads[0]).toMatch(
      new RegExp(`^${ID}/[0-9a-f-]{36}/Guia-del-camp\\.pdf$`),
    );
    expect(api.created[0]?.p_attachments).toMatchObject([
      {
        original_name: "Guía del camp.pdf",
        stored_name: "Guia-del-camp.pdf",
        content_type: "application/pdf",
        size_bytes: PDF_BYTES.length,
        path: api.uploads[0],
      },
      { original_name: "b.pdf" },
    ]);
  });

  it("pide el correo con los archivos de esa respuesta", async () => {
    stub();

    await submit(pdf("a.pdf"));

    expect(sendEmail.mock.calls[0]?.[0]).toMatchObject({
      data: { ...KEPT_TEXT, attachmentsOf: REPLY_ID },
    });
  });

  it("la conversación los lista con nombre, tamaño y descarga", async () => {
    stub({
      replies: [
        {
          id: REPLY_ID,
          subject: "Re",
          body: "Hola",
          status: "sent",
          error: null,
          created_at: "2026-11-27T15:30:00Z",
          author: null,
          email: null,
          attachments: [
            { id: "b", position: 2, original_name: "b.png", size_bytes: 2048 },
            {
              id: "a",
              position: 1,
              original_name: `${"x".repeat(120)}.pdf`,
              size_bytes: 100,
            },
          ],
        },
      ],
    });

    const { replies } = await detailLoader(buildArgs());

    const [first, second] = replies[0]?.attachments ?? [];
    expect(first?.name).toMatch(/^x+….pdf$/);
    expect(second).toEqual({
      id: "b",
      name: "b.png",
      size: "2 kB",
      href: `/admin/mensajes/${ID}/adjuntos/b`,
    });
  });
});

describe("adjuntos: rechazo", () => {
  it.each([
    [
      "un ejecutable renombrado",
      [new File([EXECUTABLE_BYTES], "x.pdf")],
      { reason: "type", name: "x.pdf" },
    ],
    [
      "un archivo vacío",
      [new File([], "v.pdf")],
      { reason: "empty", name: "v.pdf" },
    ],
    [
      "un sexto archivo",
      Array.from({ length: 6 }, () => pdf("a.pdf")),
      { reason: "count" },
    ],
    [
      "más de 10 MB",
      [new File([PDF_BYTES, new Uint8Array(10 * 1024 * 1024)], "g.pdf")],
      { reason: "size" },
    ],
  ])("con %s no guarda nada y conserva el texto", async (_, files, problem) => {
    const api = stub();

    const { outcome, status } = await submit(...files);

    expect(status).toBe(400);
    expect(outcome).toMatchObject({
      status: "invalid",
      values: KEPT_TEXT,
      attachmentProblems: [problem],
    });
    expect(api.uploads).toHaveLength(0);
    expect(api.created).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("a una petición enorme le responde con un error legible", async () => {
    const api = stub();

    const { outcome, status } = await submit(
      new File([new Uint8Array(MAX_REPLY_REQUEST_BYTES)], "g.pdf"),
    );

    expect(status).toBe(413);
    expect(outcome).toMatchObject({ status: "invalid", formError: "tooLarge" });
    expect(api.created).toHaveLength(0);
  });
});

describe("adjuntos: fallo al guardar", () => {
  it("no deja la respuesta a medias, no la envía y lo dice", async () => {
    const api = stub({ failingUpload: 2 });

    const { outcome, status } = await submit(pdf("a.pdf"), pdf("b.pdf"));

    expect(status).toBe(500);
    expect(outcome).toMatchObject({
      status: "invalid",
      formError: "storage",
      values: KEPT_TEXT,
    });
    // También la que falló, por si alcanzó a quedar.
    expect(api.removed).toHaveLength(2);
    expect(api.removed[0]).toBe(api.uploads[0]);
    expect(api.created).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(api.auditRows).toHaveLength(0);
  });
});

describe("adjuntos: la respuesta no se pudo guardar", () => {
  it("si la base la rechazó, retira lo subido y no envía", async () => {
    const api = stub({ saveFailure: "database" });

    await expect(submit(pdf("a.pdf"))).rejects.toThrow(/No se pudo guardar/);

    expect(api.removed).toEqual(api.uploads);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("con el mensaje archivado también", async () => {
    const api = stub({ saveFailure: "archived" });

    const { outcome } = await submit(pdf("a.pdf"));

    expect(outcome).toMatchObject({ formError: "archived" });
    expect(api.removed).toEqual(api.uploads);
  });

  it("sin saber si quedó guardada, conserva los archivos", async () => {
    const api = stub({ saveFailure: "network" });

    await expect(submit(pdf("a.pdf"))).rejects.toThrow(/No se pudo guardar/);

    expect(api.uploads).toHaveLength(1);
    expect(api.removed).toHaveLength(0);
  });
});

describe("adjuntos: doble envío", () => {
  it("retira las copias sobrantes", async () => {
    const api = stub({
      existing: [{ original_name: "a.pdf", size_bytes: PDF_BYTES.length }],
    });

    const { outcome } = await submit(pdf("a.pdf"));

    expect(outcome.status).toBe("sent");
    expect(api.removed).toEqual(api.uploads);
  });

  it("con la misma llave y otros archivos no envía", async () => {
    stub({ existing: [] });

    const { outcome } = await submit(pdf("a.pdf"));

    expect(outcome).toMatchObject({ status: "invalid", formError: "stale" });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("adjuntos: bitácora", () => {
  it("guarda cuántos archivos llevaba, sin sus nombres", async () => {
    const api = stub();

    await submit(pdf("secreto.pdf"), pdf("otro.pdf"));

    expect(api.auditRows).toHaveLength(1);
    expect(api.auditRows[0]).toMatchObject({
      details: { after: { reply_id: REPLY_ID, attachment_count: 2 } },
    });
    expect(JSON.stringify(api.auditRows[0])).not.toMatch(/secreto|otro/);
  });
});
