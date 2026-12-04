import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BunnyStream, BunnyVideo } from "~/lib/bunny/stream";
import { PANEL_ADMIN_PAGES } from "~/lib/i18n/panel-pages";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import {
  ADMIN_PROFILE,
  buildSessionCookie,
  FAKE_USER_ID,
} from "~/testing/fake-supabase";
import { stubTipsApi, type FakeTipsApi } from "~/testing/fake-tips-api";

import { TEST_ENV } from "../../../tests/support/test-env";
import { action, loader } from "./tip-import";

const openBunnyStream = vi.hoisted(() => vi.fn());

vi.mock("~/lib/bunny/open-bunny-stream.server", () => ({ openBunnyStream }));

const PAGE_SIZE = 50;
const TITLE_LIMIT = 120;

function videoId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function video(index: number, changes: Partial<BunnyVideo> = {}): BunnyVideo {
  return {
    id: videoId(index),
    title: `Video ${String(index)}`,
    durationSeconds: 47,
    orientation: "vertical",
    status: "ready",
    uploadedAt: null,
    thumbnailUrl: `https://videos-de-prueba.b-cdn.net/${videoId(index)}/thumbnail.jpg`,
    ...changes,
  };
}

/** Un Bunny que entrega `videos` en páginas del tamaño que le pidan, con un
 * tope propio para probar que se piden todas. */
function stubBunny(
  videos: readonly BunnyVideo[],
  { pageCap = 1000 }: { pageCap?: number } = {},
): ReturnType<typeof vi.fn<BunnyStream["listVideos"]>> {
  const listVideos = vi.fn<BunnyStream["listVideos"]>(
    ({ page, itemsPerPage }) => {
      const size = Math.min(itemsPerPage, pageCap);
      const start = (page - 1) * size;
      return Promise.resolve({
        ok: true,
        value: {
          totalItems: videos.length,
          videos: videos.slice(start, start + size),
        },
      });
    },
  );
  openBunnyStream.mockReturnValue({ listVideos });
  return listVideos;
}

const OFFLINE = {
  ok: false,
  error: { kind: "offline", detail: "No hubo respuesta de Bunny." },
} as const;

function stubBunnyDown(): void {
  openBunnyStream.mockReturnValue({
    listVideos: () => Promise.resolve(OFFLINE),
  });
}

function buildRequestArgs<Args>(
  path: string,
  {
    fields,
    cookie = buildSessionCookie(TEST_ENV.SUPABASE_URL),
  }: { fields?: [string, string][]; cookie?: string } = {},
): Args {
  const request = new Request(`http://localhost${path}`, {
    method: fields === undefined ? "GET" : "POST",
    headers: { Cookie: cookie },
    body: fields === undefined ? undefined : new URLSearchParams(fields),
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  return { request, context, params: {} } as unknown as Args;
}

function list(path = "/admin/tips/importar"): ReturnType<typeof loader> {
  return loader(buildRequestArgs(path));
}

async function listReady(
  path?: string,
): Promise<Extract<Awaited<ReturnType<typeof loader>>, { status: "ready" }>> {
  const view = await list(path);
  if (view.status !== "ready") throw new Error("Se esperaba la lista");
  return view;
}

function send(...ids: string[]): ReturnType<typeof action> {
  return action(
    buildRequestArgs("/admin/tips/importar", {
      fields: ids.map((id) => ["video", id]),
    }),
  );
}

/** El estado y el cuerpo de lo que responde el `action`. */
function readResult(result: unknown): { status: number; body: unknown } {
  const wrapped = result as { data?: unknown; init?: ResponseInit | null };
  return wrapped.data === undefined
    ? { status: 200, body: result }
    : { status: wrapped.init?.status ?? 200, body: wrapped.data };
}

interface SentVideo {
  readonly bunny_video_id: string;
  readonly title: string;
  readonly slug: string;
  readonly orientation: string | null;
  readonly duration_seconds: number | null;
  readonly thumbnail_url: string | null;
}

function sentVideos(api: FakeTipsApi): readonly SentVideo[] {
  return api.tipCalls
    .filter(({ name }) => name === "import_tips")
    .flatMap(({ args }) => args.p_videos as SentVideo[]);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  openBunnyStream.mockReset();
});

describe("importar de bunny: lista", () => {
  it("muestra solo los videos que no son un tip", async () => {
    stubTipsApi({ importedVideoIds: [videoId(2)] });
    stubBunny([video(1), video(2), video(3)]);

    const view = await listReady();

    expect(view.videos.map(({ id }) => id)).toEqual([videoId(1), videoId(3)]);
    expect(view.total).toBe(2);
  });

  it("entrega miniatura, título, duración, orientación y estado", async () => {
    stubTipsApi();
    stubBunny([video(1, { orientation: "horizontal" })]);

    const { videos } = await listReady();

    expect(videos).toEqual([
      {
        id: videoId(1),
        title: "Video 1",
        duration: "0:47",
        orientation: "horizontal",
        status: "ready",
        thumbnailUrl: video(1).thumbnailUrl,
        uploaded: null,
      },
    ]);
  });

  it("de uno sin terminar no dice duración ni orientación", async () => {
    stubTipsApi();
    stubBunny([
      video(1, { status: "processing", durationSeconds: 0 }),
      video(2, { status: "failed", durationSeconds: 0, title: "  " }),
    ]);

    const { videos } = await listReady();

    expect(videos).toMatchObject([
      { status: "processing", duration: null, orientation: null },
      { status: "failed", duration: null, orientation: null, title: null },
    ]);
  });

  it("pagina de 50 en 50", async () => {
    stubTipsApi();
    stubBunny(Array.from({ length: 53 }, (_, index) => video(index + 1)));

    const first = await listReady();
    const second = await listReady("/admin/tips/importar?pagina=2");

    expect(first.videos).toHaveLength(PAGE_SIZE);
    expect(first).toMatchObject({
      total: 53,
      page: 1,
      pageCount: 2,
      previousHref: null,
      nextHref: "/admin/tips/importar?pagina=2",
    });
    expect(second.videos.map(({ id }) => id)).toEqual([
      videoId(51),
      videoId(52),
      videoId(53),
    ]);
    expect(second).toMatchObject({
      previousHref: "/admin/tips/importar",
      nextHref: null,
    });
  });

  it("una página más allá del final muestra la última", async () => {
    stubTipsApi();
    stubBunny([video(1)]);

    const view = await listReady("/en/admin/tips/import?pagina=9");

    expect(view).toMatchObject({ page: 1, pageCount: 1 });
  });

  it("pide a Bunny todas las páginas de la librería", async () => {
    stubTipsApi();
    const listVideos = stubBunny([video(1), video(2), video(3)], {
      pageCap: 2,
    });

    const view = await listReady();

    expect(view.total).toBe(3);
    expect(listVideos.mock.calls.map(([request]) => request)).toEqual([
      { page: 1, itemsPerPage: 1000 },
      { page: 2, itemsPerPage: 1000 },
    ]);
  });

  it("un video que Bunny repite entre dos páginas sale una vez", async () => {
    stubTipsApi();
    stubBunny([video(1), video(2), video(2)], { pageCap: 2 });

    expect((await listReady()).total).toBe(2);
  });

  it("sin videos pendientes entrega la lista vacía", async () => {
    stubTipsApi({ importedVideoIds: [videoId(1)] });
    stubBunny([video(1)]);

    expect(await listReady()).toMatchObject({ videos: [], total: 0 });
  });

  it("si la base falla, la pantalla falla", async () => {
    stubTipsApi({ tipsFailureStatus: 500 });
    stubBunny([video(1)]);

    await expect(list()).rejects.toThrow(/tips/);
  });

  it("es una pantalla del panel solo para admin", () => {
    expect(PANEL_ADMIN_PAGES.map(({ id }) => id)).toContain("adminTipImport");
  });
});

describe("importar de bunny: crear", () => {
  it("manda un borrador por video con sus datos y su título (AC-026)", async () => {
    const api = stubTipsApi();
    stubBunny([
      video(1, { title: "Recepción básica" }),
      video(2, { orientation: "horizontal", durationSeconds: 128 }),
      video(3),
    ]);

    const result = await send(videoId(1), videoId(2));

    expect(readResult(result)).toEqual({
      status: 200,
      body: {
        status: "imported",
        createdCount: 2,
        alreadyImported: [],
        unavailableCount: 0,
      },
    });
    expect(sentVideos(api)).toEqual([
      {
        bunny_video_id: videoId(1),
        title: "Recepción básica",
        slug: "recepcion-basica",
        orientation: "vertical",
        duration_seconds: 47,
        thumbnail_url: video(1).thumbnailUrl,
      },
      {
        bunny_video_id: videoId(2),
        title: "Video 2",
        slug: "video-2",
        orientation: "horizontal",
        duration_seconds: 128,
        thumbnail_url: video(2).thumbnailUrl,
      },
    ]);
  });

  it("no manda una duración de cero ni la orientación que no conoce", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { durationSeconds: 0, thumbnailUrl: null })]);

    await send(videoId(1));

    expect(sentVideos(api)).toMatchObject([
      { duration_seconds: null, orientation: null, thumbnail_url: null },
    ]);
  });

  it("hace una sola escritura para toda la tanda", async () => {
    const api = stubTipsApi();
    stubBunny([video(1), video(2)]);

    await send(videoId(1), videoId(2));

    expect(
      api.tipCalls.filter(({ name }) => name === "import_tips"),
    ).toHaveLength(1);
  });

  it.each([
    ["que no ha terminado", { status: "processing" }],
    ["que falló", { status: "failed" }],
  ] as const)(
    "no importa uno %s aunque el envío lo pida",
    async (_case, changes) => {
      const api = stubTipsApi();
      stubBunny([video(1), video(2, changes)]);

      const result = await send(videoId(1), videoId(2));

      expect(readResult(result).body).toMatchObject({
        createdCount: 1,
        unavailableCount: 1,
      });
      expect(sentVideos(api)).toHaveLength(1);
    },
  );

  it("cuenta como no disponible uno que ya no está en la librería", async () => {
    const api = stubTipsApi();
    stubBunny([video(1)]);

    const result = await send(videoId(9));

    expect(readResult(result).body).toMatchObject({
      status: "imported",
      createdCount: 0,
      unavailableCount: 1,
    });
    expect(sentVideos(api)).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });
});

describe("importar de bunny: repetidos", () => {
  it("un doble envío crea uno solo y nombra el que ya estaba", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "Saque flotado" })]);

    const first = await send(videoId(1));
    const second = await send(videoId(1));

    expect(readResult(first).body).toMatchObject({ createdCount: 1 });
    expect(readResult(second)).toEqual({
      status: 200,
      body: {
        status: "imported",
        createdCount: 0,
        alreadyImported: ["Saque flotado"],
        unavailableCount: 0,
      },
    });
    expect(api.auditRows).toHaveLength(1);
  });

  it("de una tanda mezclada crea los nuevos y nombra los demás", async () => {
    stubTipsApi({ importedVideoIds: [videoId(2)] });
    stubBunny([video(1), video(2)]);

    const result = await send(videoId(1), videoId(2));

    expect(readResult(result).body).toMatchObject({
      createdCount: 1,
      alreadyImported: ["Video 2"],
    });
  });

  it("un video repetido en el mismo envío cuenta una vez", async () => {
    const api = stubTipsApi();
    stubBunny([video(1)]);

    await send(videoId(1), videoId(1));

    expect(sentVideos(api)).toHaveLength(1);
  });

  it("no lee los tips antes de insertar: la base decide", async () => {
    const api = stubTipsApi();
    stubBunny([video(1)]);

    await send(videoId(1));

    expect(api.tipCalls.map(({ name }) => name)).toEqual(["import_tips"]);
  });
});

describe("importar de bunny: títulos", () => {
  it("uno sin título se importa con uno provisional", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: " \u0000 " }), video(2)]);

    const result = await send(videoId(1), videoId(2));

    expect(readResult(result).body).toMatchObject({ createdCount: 2 });
    expect(sentVideos(api)[0]).toMatchObject({
      title: "Video sin título 00000000",
      slug: "video-sin-titulo-00000000",
    });
  });

  it("uno de más de 120 caracteres se recorta sin partir un emoji", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "🏐".repeat(TITLE_LIMIT + 5) })]);

    await send(videoId(1));

    expect(sentVideos(api)[0]?.title).toBe("🏐".repeat(TITLE_LIMIT));
  });

  it("el recorte no deja espacios al final", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: `${"a".repeat(TITLE_LIMIT - 1)} bcd` })]);

    await send(videoId(1));

    expect(sentVideos(api)[0]?.title).toBe("a".repeat(TITLE_LIMIT - 1));
  });

  // La base rechaza media pareja suelta y, con ella, toda la tanda.
  it("quita las mitades sueltas de un carácter y conserva los emoji", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "Sa\udc00que 🏐\ud800" })]);

    await send(videoId(1));

    expect(sentVideos(api)[0]?.title).toBe("Saque 🏐");
  });

  it("cambia por espacios los caracteres de control", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "  Saque\u0000\nflotado  " })]);

    await send(videoId(1));

    expect(sentVideos(api)[0]?.title).toBe("Saque flotado");
  });
});

describe("importar de bunny: errores", () => {
  it("con Bunny caído la lista lo dice", async () => {
    stubTipsApi();
    stubBunnyDown();

    await expect(list()).resolves.toEqual({ status: "unavailable" });
  });

  it("si falla una página que no es la primera, tampoco muestra media lista", async () => {
    stubTipsApi();
    openBunnyStream.mockReturnValue({
      listVideos: ({ page }: { page: number }) =>
        Promise.resolve(
          page === 1
            ? { ok: true, value: { totalItems: 2, videos: [video(1)] } }
            : OFFLINE,
        ),
    });

    await expect(list()).resolves.toEqual({ status: "unavailable" });
  });

  it("con Bunny caído el envío lo dice y no toca la base", async () => {
    const api = stubTipsApi();
    stubBunnyDown();

    const result = await send(videoId(1));

    expect(readResult(result)).toEqual({
      status: 400,
      body: { status: "bunnyDown" },
    });
    expect(api.tipCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });

  it.each([
    ["sin videos", []],
    ["con valores que no son un video", ["", "../otro"]],
  ])("un envío %s se rechaza y lo dice", async (_case, ids) => {
    const api = stubTipsApi();
    const listVideos = stubBunny([video(1)]);

    const result = await send(...ids);

    expect(readResult(result)).toEqual({
      status: 400,
      body: { status: "empty" },
    });
    expect(listVideos).not.toHaveBeenCalled();
    expect(api.tipCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });

  it("si la base falla no escribe en la bitácora", async () => {
    const api = stubTipsApi({ tipsFailureStatus: 500 });
    stubBunny([video(1)]);

    await expect(send(videoId(1))).rejects.toThrow(/import/);
    expect(api.auditRows).toEqual([]);
  });

  it.each([
    ["un comprador", "buyer"],
    ["el staff", "staff"],
  ] as const)("%s no puede importar", async (_case, role) => {
    const api = stubTipsApi({ profile: { ...ADMIN_PROFILE, role } });
    stubBunny([video(1)]);

    await expect(send(videoId(1))).rejects.toBeDefined();
    expect(api.tipCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });
});

describe("importar de bunny: bitácora", () => {
  it("deja una sola entrada con cuántos tips creó", async () => {
    const api = stubTipsApi({ importedVideoIds: [videoId(3)] });
    stubBunny([video(1), video(2), video(3)]);

    await send(videoId(1), videoId(2), videoId(3));

    expect(api.auditRows).toEqual([
      {
        actor_id: FAKE_USER_ID,
        action: "tip.import",
        entity: "tip",
        entity_id: null,
        details: {
          key: "bunny_import",
          before: null,
          after: {
            created_count: 2,
            tip_ids: [expect.any(String), expect.any(String)],
          },
        },
      },
    ]);
  });
});

function sendAll(): ReturnType<typeof action> {
  return action(
    buildRequestArgs("/admin/tips/importar", { fields: [["intent", "all"]] }),
  );
}

describe("importar de bunny: todos", () => {
  it("la lista dice cuántos videos listos hay en todas las páginas", async () => {
    stubTipsApi({ importedVideoIds: [videoId(1)] });
    stubBunny([
      ...Array.from({ length: 60 }, (_, index) => video(index + 1)),
      video(70, { status: "processing" }),
      video(71, { status: "failed" }),
    ]);

    const view = await listReady();

    expect(view).toMatchObject({ total: 61, readyCount: 59 });
  });

  it("crea un borrador por cada video listo de toda la librería", async () => {
    const api = stubTipsApi({ importedVideoIds: [videoId(1)] });
    stubBunny([
      ...Array.from({ length: 120 }, (_, index) => video(index + 2)),
      video(500, { status: "processing" }),
      video(501, { status: "failed" }),
    ]);

    const result = await sendAll();

    expect(readResult(result).body).toMatchObject({
      status: "imported",
      createdCount: 120,
      unavailableCount: 2,
    });
    expect(sentVideos(api)).toHaveLength(120);
    expect(sentVideos(api).map(({ bunny_video_id: id }) => id)).not.toContain(
      videoId(500),
    );
  });

  it("no depende de los ids que mande el navegador", async () => {
    const api = stubTipsApi();
    stubBunny([video(1), video(2)]);

    await action(
      buildRequestArgs("/admin/tips/importar", {
        fields: [
          ["intent", "all"],
          ["video", videoId(1)],
        ],
      }),
    );

    expect(sentVideos(api)).toHaveLength(2);
  });

  it("sin videos listos no crea nada y dice cuántos no se importaron", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { status: "processing" })]);

    const result = await sendAll();

    expect(readResult(result).body).toMatchObject({
      status: "imported",
      createdCount: 0,
      unavailableCount: 1,
    });
    expect(sentVideos(api)).toEqual([]);
  });

  it("deja fuera lo que ya es un tip y no lo cuenta como no importado", async () => {
    const api = stubTipsApi({
      importedVideoIds: [videoId(1), videoId(2)],
    });
    stubBunny([
      video(1),
      video(2, { status: "processing" }),
      video(3),
      video(4, { status: "failed" }),
    ]);

    const result = await sendAll();

    expect(readResult(result).body).toEqual({
      status: "imported",
      createdCount: 1,
      alreadyImported: [],
      unavailableCount: 1,
    });
    expect(sentVideos(api).map(({ bunny_video_id: id }) => id)).toEqual([
      videoId(3),
    ]);
  });
});

describe("importar de bunny: todos, repetidos", () => {
  // Lo que ya era un tip al llegar el envío no entra en "todos": el segundo
  // envío no tiene nada que crear y no lista la librería como repetida. Los
  // repetidos se nombran cuando los dos envíos se cruzan (ver "carrera").
  it("un segundo envío seguido no crea nada ni nombra lo que ya era un tip", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "Saque flotado" }), video(2)]);

    const first = await sendAll();
    const second = await sendAll();

    expect(readResult(first).body).toMatchObject({ createdCount: 2 });
    expect(readResult(second).body).toMatchObject({
      createdCount: 0,
      alreadyImported: [],
    });
    expect(api.auditRows).toHaveLength(1);
  });
});

describe("importar de bunny: todos, carrera", () => {
  it("dos envíos a la vez crean uno solo por video y el segundo nombra los repetidos", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "Saque flotado" })]);

    const [first, second] = await Promise.all([sendAll(), sendAll()]);

    const created = [first, second].map(
      (result) =>
        (readResult(result).body as { createdCount: number }).createdCount,
    );
    expect([...created].sort((a, b) => a - b)).toEqual([0, 1]);
    expect(api.auditRows).toHaveLength(1);
    const named = [first, second]
      .map((result) => readResult(result).body as { alreadyImported: string[] })
      .flatMap(({ alreadyImported }) => alreadyImported);
    expect(named).toEqual(["Saque flotado"]);
  });
});

describe("importar de bunny: todos, errores", () => {
  it("con Bunny caído lo dice y no crea nada", async () => {
    const api = stubTipsApi();
    stubBunnyDown();

    const result = await sendAll();

    expect(readResult(result)).toEqual({
      status: 400,
      body: { status: "bunnyDown" },
    });
    expect(api.tipCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });
});

describe("importar de bunny: todos, bitácora", () => {
  it("deja una entrada con cuántos tips creó", async () => {
    const api = stubTipsApi();
    stubBunny([video(1), video(2), video(3)]);

    await sendAll();

    expect(api.auditRows).toMatchObject([
      {
        action: "tip.import",
        details: { after: { created_count: 3 } },
      },
    ]);
  });
});

describe("importar de bunny: librería grande", () => {
  it("con 1000 videos pendientes los crea en una sola tanda", async () => {
    const api = stubTipsApi();
    stubBunny(Array.from({ length: 1000 }, (_, index) => video(index + 1)));

    const result = await sendAll();

    expect(readResult(result).body).toMatchObject({ createdCount: 1000 });
    expect(
      api.tipCalls.filter(({ name }) => name === "import_tips"),
    ).toHaveLength(1);
  });
});

const IMPORT_PATH = "/admin/tips/importar";

async function listTitles(search: string): Promise<(string | null)[]> {
  const view = await listReady(`${IMPORT_PATH}${search}`);
  return view.videos.map(({ title }) => title);
}

function sendAllFiltered(search: string): ReturnType<typeof action> {
  return action(
    buildRequestArgs(`${IMPORT_PATH}${search}`, {
      fields: [["intent", "all"]],
    }),
  );
}

function stubSearchLibrary(): void {
  stubTipsApi();
  stubBunny([
    video(1, { title: "Recepción baja" }),
    video(2, { title: "Saque flotado" }),
    video(3, { title: "RECEPCION alta" }),
    video(4, { title: "" }),
  ]);
}

describe("importar de bunny: buscar", () => {
  it.each(["recepcion", "RECEPCIÓN", "  Recepción  "])(
    "buscar %j no distingue mayúsculas ni tildes",
    async (search) => {
      stubSearchLibrary();

      expect(await listTitles(`?buscar=${encodeURIComponent(search)}`)).toEqual(
        ["Recepción baja", "RECEPCION alta"],
      );
    },
  );

  it("una búsqueda vacía muestra todo", async () => {
    stubSearchLibrary();

    expect(await listTitles("?buscar=%20")).toHaveLength(4);
  });

  it("una búsqueda de más de 100 caracteres se recorta", async () => {
    stubTipsApi();
    stubBunny([video(1, { title: "a".repeat(100) })]);

    const view = await listReady(`${IMPORT_PATH}?buscar=${"a".repeat(5000)}`);

    expect(view.videos).toHaveLength(1);
    expect(view.query.search).toBe("a".repeat(100));
  });

  it("el contador distingue los que coinciden de los pendientes", async () => {
    stubSearchLibrary();

    const view = await listReady(`${IMPORT_PATH}?buscar=saque`);

    expect(view).toMatchObject({ matching: 1, total: 4 });
  });
});

function stubFilterLibrary(): void {
  stubTipsApi();
  stubBunny([
    video(1, { title: "Saque uno" }),
    video(2, { title: "Saque dos", orientation: "horizontal" }),
    video(3, { title: "Bloqueo", orientation: "horizontal" }),
    video(4, { title: "Saque tres", status: "processing" }),
    video(5, { title: "Saque cuatro", status: "failed", durationSeconds: 0 }),
  ]);
}

describe("importar de bunny: filtrar", () => {
  it.each([
    ["?orientacion=vertical", ["Saque uno", "Saque tres"]],
    ["?orientacion=horizontal", ["Saque dos", "Bloqueo"]],
    ["?estado=ready", ["Saque uno", "Saque dos", "Bloqueo"]],
    ["?estado=processing", ["Saque tres"]],
    ["?estado=failed", ["Saque cuatro"]],
    ["?buscar=saque&estado=ready&orientacion=horizontal", ["Saque dos"]],
  ])("con %s deja solo los que coinciden", async (search, expected) => {
    stubFilterLibrary();

    expect(await listTitles(search)).toEqual(expected);
  });

  it("el número de listos es el de los que coinciden", async () => {
    stubFilterLibrary();

    const view = await listReady(`${IMPORT_PATH}?buscar=saque`);

    expect(view).toMatchObject({ matching: 4, readyCount: 2 });
  });
});

function stubDatedLibrary(): void {
  stubTipsApi();
  stubBunny([
    video(1, { title: "Beta", uploadedAt: "2026-01-02T10:00:00.000Z" }),
    video(2, { title: "Sin fecha" }),
    video(3, { title: "álamo", uploadedAt: "2026-03-05T10:00:00.000Z" }),
    video(4, { title: "", uploadedAt: "2026-02-01T10:00:00.000Z" }),
  ]);
}

describe("importar de bunny: ordenar", () => {
  it.each([
    ["", ["álamo", null, "Beta", "Sin fecha"]],
    ["?orden=oldest", ["Beta", null, "álamo", "Sin fecha"]],
    ["?orden=title", ["álamo", "Beta", "Sin fecha", null]],
  ])("con %j el orden es el esperado", async (search, expected) => {
    stubDatedLibrary();

    expect(await listTitles(search)).toEqual(expected);
  });

  it("la tarjeta lleva la fecha en el idioma, en la hora de Colombia", async () => {
    stubTipsApi();
    stubBunny([video(1, { uploadedAt: "2026-03-05T02:00:00.000Z" })]);

    const spanish = await listReady();
    const english = await listReady("/en/admin/tips/import");

    expect(spanish.videos[0]?.uploaded).toEqual({
      dateTime: "2026-03-05T02:00:00.000Z",
      date: "4 de marzo de 2026",
    });
    expect(english.videos[0]?.uploaded?.date).toBe("March 4, 2026");
  });
});

describe("importar de bunny: dirección", () => {
  it("los enlaces de paginación conservan búsqueda, filtros y orden", async () => {
    stubTipsApi();
    stubBunny(Array.from({ length: 53 }, (_, index) => video(index + 1)));
    const filters =
      "buscar=video&orientacion=vertical&estado=ready&orden=title";

    const first = await listReady(`${IMPORT_PATH}?${filters}`);
    const second = await listReady(`${IMPORT_PATH}?${filters}&pagina=2`);

    expect(first.nextHref).toBe(`${IMPORT_PATH}?${filters}&pagina=2`);
    expect(second.previousHref).toBe(`${IMPORT_PATH}?${filters}`);
  });

  it("los valores que no existen se ignoran", async () => {
    stubFilterLibrary();

    const view = await listReady(
      `${IMPORT_PATH}?orientacion=diagonal&estado=draft&orden=azar&pagina=x`,
    );

    expect(view.query).toEqual({
      search: "",
      orientation: null,
      status: null,
      order: "newest",
      page: 1,
    });
    expect(view.videos).toHaveLength(5);
  });
});

describe("importar de bunny: sin resultados", () => {
  it("distingue nada coincide de nada pendiente", async () => {
    stubFilterLibrary();
    const noMatch = await listReady(`${IMPORT_PATH}?buscar=zzz`);
    stubTipsApi();
    stubBunny([]);
    const nothingPending = await listReady(`${IMPORT_PATH}?buscar=zzz`);

    expect(noMatch).toMatchObject({ matching: 0, total: 5, videos: [] });
    expect(nothingPending).toMatchObject({ matching: 0, total: 0 });
  });
});

describe("importar de bunny: todos con filtro", () => {
  it("importa solo los listos que coinciden", async () => {
    const api = stubTipsApi({ importedVideoIds: [videoId(2)] });
    stubBunny([
      video(1, { title: "Saque uno" }),
      video(2, { title: "Saque dos" }),
      video(3, { title: "Bloqueo" }),
      video(4, { title: "Saque tres", status: "processing" }),
    ]);

    const result = await sendAllFiltered("?buscar=saque&pagina=3");

    expect(readResult(result).body).toMatchObject({
      createdCount: 1,
      unavailableCount: 1,
    });
    expect(sentVideos(api).map(({ bunny_video_id: id }) => id)).toEqual([
      videoId(1),
    ]);
  });

  it("un filtro no limita lo elegido a mano", async () => {
    const api = stubTipsApi();
    stubBunny([video(1, { title: "Saque" }), video(2, { title: "Bloqueo" })]);

    await action(
      buildRequestArgs(`${IMPORT_PATH}?buscar=saque`, {
        fields: [["video", videoId(2)]],
      }),
    );

    expect(sentVideos(api)).toHaveLength(1);
  });
});

describe("importar de bunny: buscar con eñe", () => {
  it("la eñe no es una ene con tilde", async () => {
    stubTipsApi();
    stubBunny([video(1, { title: "Año nuevo" }), video(2, { title: "Ano" })]);

    expect(await listTitles("?buscar=ano")).toEqual(["Ano"]);
    expect(await listTitles("?buscar=A%C3%91O")).toEqual(["Año nuevo"]);
  });
});
