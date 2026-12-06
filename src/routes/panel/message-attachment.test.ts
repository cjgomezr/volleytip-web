import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DOWNLOAD_LINK_SECONDS } from "~/lib/panel/message-attachment.server";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import { SAMPLE_MESSAGE } from "~/testing/fake-messages-table";
import {
  ADMIN_PROFILE,
  buildSessionCookie,
  stubSupabase,
} from "~/testing/fake-supabase";

import { TEST_ENV } from "../../../tests/support/test-env";
import { loader } from "./message-attachment";

const ATTACHMENT_ID = "33333333-2222-4333-8444-555555555555";

interface SignRequest {
  readonly path: string;
  readonly body: unknown;
}

function stub(
  found: boolean,
  role: "admin" | "staff" | "buyer" = "admin",
): SignRequest[] {
  stubSupabase({ profile: { ...ADMIN_PROFILE, role } });
  const fallback = globalThis.fetch;
  const signed: SignRequest[] = [];

  async function answer(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/rest/v1/message_attachments") {
      return Response.json(
        found ? [{ path: "m/x/guia.pdf", stored_name: "guia.pdf" }] : [],
      );
    }
    if (pathname.startsWith("/storage/v1/object/sign/")) {
      signed.push({ path: pathname, body: await request.json() });
      return Response.json({ signedURL: "/object/sign/x?token=t" });
    }
    return fallback(request);
  }

  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      answer(new Request(input, init)),
  );
  return signed;
}

function open(cookie: string): Promise<Response> {
  const request = new Request("http://localhost/admin/mensajes/x/adjuntos/y", {
    headers: { Cookie: cookie },
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  return loader({
    request,
    context,
    params: { messageId: SAMPLE_MESSAGE.id, attachmentId: ATTACHMENT_ID },
  } as unknown as Parameters<typeof loader>[0]);
}

const SESSION = buildSessionCookie(TEST_ENV.SUPABASE_URL);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adjuntos: descarga", () => {
  it("da a un admin un enlace que vence en minutos", async () => {
    const signed = stub(true);

    const response = await open(SESSION);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toContain("token=t");
    expect(response.headers.get("Location")).toContain("download=guia.pdf");
    expect(signed).toEqual([
      {
        path: "/storage/v1/object/sign/message-attachments/m/x/guia.pdf",
        body: { expiresIn: DOWNLOAD_LINK_SECONDS },
      },
    ]);
    expect(DOWNLOAD_LINK_SECONDS).toBeLessThanOrEqual(300);
  });

  it("sin sesión no hay enlace", async () => {
    const signed = stub(true);

    const thrown: unknown = await open("").catch((error: unknown) => error);

    expect(thrown).toBeDefined();
    expect(signed).toHaveLength(0);
  });

  it.each(["staff", "buyer"] as const)("a un %s tampoco", async (role) => {
    const signed = stub(true, role);

    const thrown: unknown = await open(SESSION).catch(
      (error: unknown) => error,
    );

    expect(thrown).toBeDefined();
    expect(signed).toHaveLength(0);
  });

  it("responde 404 si no es de ese mensaje", async () => {
    stub(false);

    await expect(open(SESSION)).rejects.toMatchObject({
      init: { status: 404 },
    });
  });
});
