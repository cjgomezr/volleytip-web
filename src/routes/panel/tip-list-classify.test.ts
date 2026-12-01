import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PANEL_ADMIN_PAGES } from "~/lib/i18n/panel-pages";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import { FAKE_BUNNY_VIDEOS } from "~/testing/fake-bunny-stream.server";
import { buildSessionCookie } from "~/testing/fake-supabase";
import {
  stubTipsApi,
  type FakePanelTipRow,
  type FakeStoredTip,
  type FakeTipsApi,
  type FakeTipsOptions,
} from "~/testing/fake-tips-api";

import { TEST_ENV } from "../../../tests/support/test-env";
import * as classifyRoute from "./tip-classify";
import * as publishRoute from "./tip-list-publish";
import { loader as loadList } from "./tips";

const TIP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const FILTERS = "?buscar=saque&estado=draft&pagina=2";
const PAGE_SIZE = 50;
const THUMBNAIL = "https://miniaturas.prueba.volleytip.test/uno.jpg";
const FUTURE = "2099-03-01T15:00:00+00:00";

function videoWithStatus(status: string): string {
  const video = FAKE_BUNNY_VIDEOS.find((item) => item.status === status);
  if (video === undefined) throw new Error(`No hay un video ${status}`);
  return video.id;
}

function storedTip(changes: Partial<FakeStoredTip> = {}): FakeStoredTip {
  return {
    id: TIP_ID,
    slug: "saque-flotado",
    status: "draft",
    published_at: null,
    first_published_at: null,
    fundamental: null,
    level: null,
    tiktok_url: null,
    promo: null,
    is_featured: false,
    bunny_video_id: videoWithStatus("ready"),
    orientation: "vertical",
    duration_seconds: 47,
    thumbnail_url: THUMBNAIL,
    tip_translations: [
      {
        locale: "es",
        title: "Saque flotado",
        achievement: "Llega",
        keys: ["Uno"],
        common_error: null,
        practice: null,
      },
    ],
    ...changes,
  };
}

function listRow(changes: Partial<FakePanelTipRow> = {}): FakePanelTipRow {
  return {
    id: TIP_ID,
    slug: "saque-flotado",
    title_es: "Saque flotado",
    has_english: false,
    thumbnail_url: THUMBNAIL,
    fundamental: "serve",
    level: "basic",
    state: "draft",
    published_at: null,
    listed_at: "2026-11-20T15:00:00+00:00",
    ...changes,
  };
}

function buildArgs<Args>(
  path: string,
  {
    fields,
    tipId = TIP_ID,
  }: { fields?: Record<string, string>; tipId?: string } = {},
): Args {
  const request = new Request(`http://localhost${path}`, {
    method: fields === undefined ? "GET" : "POST",
    headers: { Cookie: buildSessionCookie(TEST_ENV.SUPABASE_URL) },
    body: fields === undefined ? undefined : new URLSearchParams(fields),
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  return { request, context, params: { tipId } } as unknown as Args;
}

function setUp(
  tip: Partial<FakeStoredTip> = {},
  options: FakeTipsOptions = {},
): FakeTipsApi {
  return stubTipsApi({ stored: storedTip(tip), ...options });
}

interface Answer {
  readonly status: number;
  readonly body: {
    readonly status: string;
    readonly tipId: string;
    readonly errors?: readonly string[];
    readonly choices?: { fundamental: string; level: string };
  };
}

function readAnswer(result: unknown): Answer {
  if (typeof result === "object" && result !== null && "data" in result) {
    const { data, init } = result as {
      data: Answer["body"];
      init?: ResponseInit | null;
    };
    return { status: init?.status ?? 200, body: data };
  }
  return { status: 200, body: result as Answer["body"] };
}

const CHOSEN = { fundamental: "reception", level: "advanced" };

async function save(
  fields: Record<string, string> = CHOSEN,
  tipId = TIP_ID,
): Promise<Answer> {
  const path = `/admin/tips/${tipId}/clasificar${FILTERS}`;
  return readAnswer(
    await classifyRoute.action(buildArgs(path, { fields, tipId })),
  );
}

async function publish(
  fields: Record<string, string> = CHOSEN,
): Promise<Answer> {
  const path = `/admin/tips/${TIP_ID}/publicar-desde-lista${FILTERS}`;
  return readAnswer(await publishRoute.action(buildArgs(path, { fields })));
}

function writeCalls(api: FakeTipsApi): FakeTipsApi["tipCalls"] {
  return api.tipCalls.filter(({ name }) => name !== "search_panel_tips");
}

function onlyWrite(api: FakeTipsApi): Readonly<Record<string, unknown>> {
  const calls = writeCalls(api);
  expect(calls.map(({ name }) => name)).toEqual(["classify_draft_tip"]);
  expect(api.tipWrites).toEqual([]);
  return calls[0]?.args ?? {};
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("clasificar desde la lista: guardar", () => {
  it("guarda el fundamento y el nivel de la fila, sin publicar", async () => {
    const api = setUp();

    const answer = await save();

    expect(answer).toMatchObject({
      status: 200,
      body: { status: "saved", tipId: TIP_ID, title: "Saque flotado" },
    });
    expect(onlyWrite(api)).toEqual({
      p_tip_id: TIP_ID,
      p_fundamental: "reception",
      p_level: "advanced",
      p_publish: false,
    });
  });

  it("deja quitar la clasificación", async () => {
    const api = setUp({ fundamental: "serve", level: "basic" });

    await save({ fundamental: "", level: "" });

    expect(onlyWrite(api)).not.toHaveProperty("p_fundamental");
    expect(onlyWrite(api)).not.toHaveProperty("p_level");
  });

  it("dice que no hay cambios si ya estaba así", async () => {
    setUp(CHOSEN);

    expect(await save()).toMatchObject({ body: { status: "unchanged" } });
  });

  it.each([
    ["un fundamento desconocido", { ...CHOSEN, fundamental: "dunk" }],
    ["un nivel desconocido", { ...CHOSEN, level: "legend" }],
    ["sin fundamento en el envío", { level: "basic" }],
    ["sin nivel en el envío", { fundamental: "serve" }],
  ])("rechaza %s", async (_case, fields) => {
    const api = setUp();

    const answer = await save(fields as Record<string, string>);

    expect(answer).toMatchObject({
      status: 400,
      body: { status: "invalid", errors: ["malformed"] },
    });
    expect(writeCalls(api)).toEqual([]);
  });

  it("devuelve lo elegido en un envío rechazado", async () => {
    setUp();

    const { body } = await save({ fundamental: "dunk", level: "basic" });

    expect(body.choices).toEqual({ fundamental: "dunk", level: "basic" });
  });

  it("no toca un tip que ya no es borrador", async () => {
    const api = setUp({ status: "published", published_at: FUTURE });

    expect(await save()).toMatchObject({
      status: 200,
      body: { status: "notDraft" },
    });
    expect(api.auditRows).toEqual([]);
  });

  it("responde 404 por un tip que no existe", async () => {
    setUp();

    await expect(save(CHOSEN, MISSING_ID)).rejects.toMatchObject({
      init: { status: 404 },
    });
    await expect(save(CHOSEN, "no-es-un-id")).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("solo escribe el tip de la dirección", async () => {
    const api = setUp();

    await save({ ...CHOSEN, tipId: OTHER_ID, p_tip_id: OTHER_ID });

    expect(onlyWrite(api).p_tip_id).toBe(TIP_ID);
  });

  it("conserva los filtros y la página al volver a pintar la lista", async () => {
    setUp({}, { tips: [listRow()], total: PAGE_SIZE + 1 });

    const view = await classifyRoute.loader(
      buildArgs(`/admin/tips/${TIP_ID}/clasificar${FILTERS}`),
    );

    expect(view.query).toEqual({
      search: "saque",
      state: "draft",
      fundamental: null,
      page: 2,
    });
    expect(view.previousHref).toBe("/admin/tips?buscar=saque&estado=draft");
  });

  it("declara sus dos rutas de acción en el panel", () => {
    expect(PANEL_ADMIN_PAGES).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "adminTipClassify",
          path: {
            es: "admin/tips/:tipId/clasificar",
            en: "admin/tips/:tipId/classify",
          },
        }),
        expect.objectContaining({
          id: "adminTipListPublish",
          path: {
            es: "admin/tips/:tipId/publicar-desde-lista",
            en: "admin/tips/:tipId/publish-from-list",
          },
        }),
      ]),
    );
  });
});

describe("clasificar desde la lista: publicar", () => {
  async function readMissing(
    row: Partial<FakePanelTipRow>,
    stored: Partial<FakeStoredTip> = {},
  ): Promise<readonly string[] | undefined> {
    setUp(stored, { tips: [listRow(row)] });
    const { rows } = await loadList(buildArgs("/admin/tips?estado=draft"));
    return rows[0]?.classify?.missing;
  }

  it("no le falta nada a una fila con todo lo exigido", async () => {
    expect(await readMissing({})).toEqual([]);
  });

  it.each([
    ["el título en español", { title_es: null }, {}, ["title"]],
    ["el fundamento", { fundamental: null }, {}, ["fundamental"]],
    ["el nivel", { level: null }, {}, ["level"]],
    ["el video", {}, { bunny_video_id: null }, ["video"]],
    [
      "un video que sigue procesando",
      {},
      { duration_seconds: null, thumbnail_url: null },
      ["video"],
    ],
    [
      "todo",
      { title_es: null, fundamental: null, level: null },
      { bunny_video_id: null },
      ["title", "fundamental", "level", "video"],
    ],
  ])("dice que falta %s", async (_case, row, stored, missing) => {
    expect(await readMissing(row, stored)).toEqual(missing);
  });

  it.each([
    "/admin/tips",
    "/admin/tips?estado=published",
    "/admin/tips?buscar=saque",
  ])("sin el filtro de borradores no ofrece controles: %s", async (path) => {
    setUp({}, { tips: [listRow()] });

    const { rows } = await loadList(buildArgs(path));

    expect(rows[0]).not.toHaveProperty("classify");
  });

  it("publica con lo elegido, tras confirmar el video en Bunny", async () => {
    const api = setUp();

    const answer = await publish();

    expect(answer).toMatchObject({
      status: 200,
      body: { status: "published", tipId: TIP_ID },
    });
    expect(onlyWrite(api)).toMatchObject({
      p_fundamental: "reception",
      p_level: "advanced",
      p_publish: true,
      p_video: {
        bunny_video_id: videoWithStatus("ready"),
        thumbnail_url: expect.any(String),
      },
    });
  });

  it("programa un borrador con fecha futura, como el editor", async () => {
    setUp({ published_at: FUTURE });

    expect(await publish()).toMatchObject({ body: { status: "scheduled" } });
  });

  it.each([
    [
      "sin título en español",
      { tip_translations: [] },
      CHOSEN,
      ["publishNeedsTitle"],
    ],
    [
      "sin fundamento ni nivel",
      {},
      { fundamental: "", level: "" },
      ["publishNeedsFundamental", "publishNeedsLevel"],
    ],
    ["sin video", { bunny_video_id: null }, CHOSEN, ["videoMissing"]],
    [
      "con el video procesando",
      { bunny_video_id: videoWithStatus("processing") },
      CHOSEN,
      ["videoProcessing"],
    ],
    [
      "con el video fallido",
      { bunny_video_id: videoWithStatus("failed") },
      CHOSEN,
      ["videoFailed"],
    ],
    [
      "con un texto que el editor no acepta",
      { tiktok_url: "https://otro.test/video" },
      CHOSEN,
      ["needsEditor"],
    ],
  ])("no publica %s", async (_case, stored, fields, errors) => {
    const api = setUp(stored);

    const answer = await publish(fields);

    expect(answer).toMatchObject({
      status: 400,
      body: { status: "invalid", errors },
    });
    expect(writeCalls(api)).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });

  it("rechaza un nivel que no existe", async () => {
    const api = setUp();

    expect(await publish({ ...CHOSEN, level: "legend" })).toMatchObject({
      status: 400,
      body: { errors: ["malformed"] },
    });
    expect(writeCalls(api)).toEqual([]);
  });

  it("no vuelve a publicar un tip que ya no es borrador", async () => {
    const api = setUp({ status: "retired" });

    expect(await publish()).toMatchObject({ body: { status: "notDraft" } });
    expect(writeCalls(api)).toEqual([]);
  });

  it("avisa si el tip cambió mientras se publicaba", async () => {
    setUp(
      {},
      {
        saveError: {
          code: "23514",
          message: "tips_video_changed_check: el video del tip cambió",
        },
      },
    );

    expect(await publish()).toMatchObject({
      status: 400,
      body: { errors: ["changed"] },
    });
  });
});

describe("clasificar desde la lista: bitácora", () => {
  it("guardar deja la misma entrada que el editor", async () => {
    const api = setUp();

    await save();

    expect(api.auditRows).toEqual([
      expect.objectContaining({
        action: "tip.update",
        entity: "tip",
        entity_id: TIP_ID,
        actor_id: expect.any(String),
        details: {
          before: { fundamental: null, level: null },
          after: { fundamental: "reception", level: "advanced" },
        },
      }),
    ]);
  });

  it("publicar deja la entrada de publicar", async () => {
    const api = setUp();

    await publish();

    expect(api.auditRows).toEqual([
      expect.objectContaining({
        action: "tip.publish",
        entity: "tip",
        entity_id: TIP_ID,
        details: {
          before: expect.objectContaining({ state: "draft" }),
          after: expect.objectContaining({
            state: "published",
            fundamental: "reception",
            level: "advanced",
          }),
        },
      }),
    ]);
  });

  it("guardar sin cambios no deja entrada", async () => {
    const api = setUp(CHOSEN);

    await save();

    expect(api.auditRows).toEqual([]);
  });
});

describe("clasificar desde la lista: sin red", () => {
  it.each([
    ["guardar", classifyRoute],
    ["publicar", publishRoute],
  ])(
    "%s responde que no se envió, sin cambiar de pantalla",
    async (_verb, route) => {
      const answer = await route.clientAction({
        serverAction: () => Promise.reject(new TypeError("Failed to fetch")),
      } as unknown as Parameters<typeof route.clientAction>[0]);

      expect(readAnswer(answer).body.status).toBe("unsent");
      expect(route).not.toHaveProperty("ErrorBoundary");
    },
  );
});
