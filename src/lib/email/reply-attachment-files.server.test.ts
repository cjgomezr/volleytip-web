import { afterEach, describe, expect, it, vi } from "vitest";

import { createServiceSupabaseClient } from "../supabase/service-client.server";
import { loadReplyAttachments } from "./reply-attachment-files.server";
import { STORAGE_TIMEOUT_MS } from "./storage-timeout.server";

const ROWS = [
  { path: "m/1/a.pdf", stored_name: "a.pdf", content_type: "application/pdf" },
  { path: "m/2/b.png", stored_name: "b.png", content_type: "image/png" },
];

function stub(
  rows: readonly unknown[],
  download: (path: string) => Promise<Response>,
): string[] {
  const queries: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/message_attachments") {
      queries.push(url.search);
      return Promise.resolve(Response.json(rows));
    }
    return download(url.pathname);
  });
  return queries;
}

function load(): ReturnType<typeof loadReplyAttachments> {
  return loadReplyAttachments(createServiceSupabaseClient(), "r1");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("adjuntos: lectura para el correo", () => {
  it("entrega cada archivo con su nombre, tipo y contenido, en orden", async () => {
    const queries = stub(ROWS, (path) => Promise.resolve(new Response(path)));

    const files = await load();

    expect(queries[0]).toContain("reply_id=eq.r1");
    expect(queries[0]).toContain("order=position.asc");
    expect(files.map(({ filename }) => filename)).toEqual(["a.pdf", "b.png"]);
    expect(files[0]?.contentType).toBe("application/pdf");
    expect(files[0]?.content.toString()).toContain("m/1/a.pdf");
  });

  it("lanza si la respuesta ya no tiene sus filas", async () => {
    stub([], () => Promise.resolve(new Response("x")));

    await expect(load()).rejects.toThrow(/ya no tiene sus adjuntos/);
  });

  it("lanza si falta un archivo", async () => {
    stub(ROWS, () =>
      Promise.resolve(Response.json({ message: "no está" }, { status: 404 })),
    );

    await expect(load()).rejects.toThrow(/No se pudo leer el adjunto/);
  });

  it("no espera sin fin a un almacenamiento que no contesta", async () => {
    vi.useFakeTimers();
    stub(ROWS, () => new Promise<Response>(() => {}));

    const failure = expect(load()).rejects.toThrow(/no respondió a tiempo/);
    await vi.advanceTimersByTimeAsync(STORAGE_TIMEOUT_MS);

    await failure;
  });
});
