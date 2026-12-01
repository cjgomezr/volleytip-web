import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PANEL_ADMIN_PAGES } from "~/lib/i18n/panel-pages";
import type { BunnyStream } from "~/lib/bunny/stream";
import { panelSessionContext } from "~/lib/panel/panel-middleware.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import { FAKE_BUNNY_VIDEOS } from "~/testing/fake-bunny-stream.server";
import { ADMIN_PROFILE, buildSessionCookie } from "~/testing/fake-supabase";
import {
  stubTipsApi,
  type FakeStoredTip,
  type FakeTipsApi,
  type FakeTipsOptions,
} from "~/testing/fake-tips-api";

import { TEST_ENV } from "../../../tests/support/test-env";
import * as editRoute from "./tip-edit";
import * as featureRoute from "./tip-feature";
import * as publishRoute from "./tip-publish";
import * as retireRoute from "./tip-retire";

// Cuando una prueba la llena, Bunny no responde.
const bunny = vi.hoisted(() => ({ isDown: false }));

vi.mock("~/lib/bunny/open-bunny-stream.server", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("~/lib/bunny/open-bunny-stream.server")
    >();
  return {
    openBunnyStream: (
      env: Parameters<typeof original.openBunnyStream>[0],
    ): BunnyStream => {
      const stream = original.openBunnyStream(env);
      if (!bunny.isDown) return stream;
      return {
        ...stream,
        getVideo: () =>
          Promise.resolve({
            ok: false,
            error: { kind: "offline", detail: "Bunny no respondió." },
          }),
      };
    },
  };
});

const TIP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const TIKTOK = "https://www.tiktok.com/@volleytip/video/123";
const PAST = "2026-01-10T15:00:00+00:00";
const FUTURE = "2099-03-01T15:00:00+00:00";
const THUMBNAIL = "https://miniaturas.prueba.volleytip.test/uno.jpg";

function videoWithStatus(status: "ready" | "processing" | "failed"): string {
  const video = FAKE_BUNNY_VIDEOS.find((each) => each.status === status);
  if (video === undefined) throw new Error(`No hay un video ${status}`);
  return video.id;
}

const READY_VIDEO = videoWithStatus("ready");

function storedTip(changes: Partial<FakeStoredTip> = {}): FakeStoredTip {
  return {
    id: TIP_ID,
    slug: "saque-flotado",
    status: "draft",
    published_at: null,
    first_published_at: null,
    fundamental: "serve",
    level: "basic",
    tiktok_url: null,
    promo: null,
    is_featured: false,
    bunny_video_id: READY_VIDEO,
    orientation: "vertical",
    duration_seconds: 47,
    thumbnail_url: THUMBNAIL,
    tip_translations: [
      {
        locale: "es",
        title: "Saque flotado",
        achievement: null,
        keys: [],
        common_error: null,
        practice: null,
      },
    ],
    ...changes,
  };
}

const PUBLISHED: Partial<FakeStoredTip> = {
  status: "published",
  published_at: PAST,
  first_published_at: PAST,
};

/** Lo que envía el editor sin tocar nada, más lo que cambie la prueba. */
function formFields(
  changes: Record<string, string> = {},
): Record<string, string> {
  const texts = Object.fromEntries(
    ["es", "en"].flatMap((code) =>
      [
        "title",
        "achievement",
        "key1",
        "key2",
        "key3",
        "commonError",
        "practice",
      ].map((part) => [`${part}.${code}`, ""]),
    ),
  );
  return {
    ...texts,
    "title.es": "Saque flotado",
    fundamental: "serve",
    level: "basic",
    tiktokUrl: "",
    promo: "",
    slug: "saque-flotado",
    publishAt: "",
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

function open(tipId = TIP_ID): ReturnType<typeof editRoute.loader> {
  return editRoute.loader(buildArgs(`/admin/tips/${tipId}`, { tipId }));
}

interface Answer {
  readonly status: number;
  readonly body: {
    readonly status: string;
    readonly values?: Record<string, string>;
    readonly fieldErrors?: Record<string, string>;
    readonly formError?: string | null;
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

async function save(changes: Record<string, string> = {}): Promise<Answer> {
  const fields = formFields(changes);
  return readAnswer(
    await editRoute.action(buildArgs(`/admin/tips/${TIP_ID}`, { fields })),
  );
}

async function publish(changes: Record<string, string> = {}): Promise<Answer> {
  const fields = formFields(changes);
  return readAnswer(
    await publishRoute.action(
      buildArgs(`/admin/tips/${TIP_ID}/publicar`, { fields }),
    ),
  );
}

async function retire(): Promise<Answer> {
  return readAnswer(
    await retireRoute.action(
      buildArgs(`/admin/tips/${TIP_ID}/retirar`, { fields: {} }),
    ),
  );
}

async function feature(featured: string): Promise<Answer> {
  return readAnswer(
    await featureRoute.action(
      buildArgs(`/admin/tips/${TIP_ID}/destacar`, { fields: { featured } }),
    ),
  );
}

function savedArgs(api: FakeTipsApi): Readonly<Record<string, unknown>> {
  const calls = api.tipCalls.filter(({ name }) => name === "save_tip");
  expect(calls).toHaveLength(1);
  return calls[0]?.args ?? {};
}

function writes(api: FakeTipsApi): number {
  const calls = api.tipCalls.filter(({ name }) => name !== "search_panel_tips");
  return calls.length + api.tipWrites.length;
}

beforeEach(() => {
  bunny.isDown = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("editor de tips: campos", () => {
  it("entrega los idiomas activos y marca los que tienen texto", async () => {
    setUp();

    const view = await open();

    expect(view.languages).toEqual([
      { code: "es", name: "Español", isDefault: true, isTranslated: true },
      { code: "en", name: "English", isDefault: false, isTranslated: false },
    ]);
  });

  it("entrega lo guardado en cada campo", async () => {
    setUp({
      tiktok_url: TIKTOK,
      promo: { type: "app" },
      is_featured: true,
      tip_translations: [
        {
          locale: "es",
          title: "Saque",
          achievement: "Llega",
          keys: ["Uno", "Dos"],
          common_error: "Prisa",
          practice: "Contra la pared",
        },
      ],
    });

    await expect(open()).resolves.toMatchObject({
      tipId: TIP_ID,
      state: "draft",
      slug: "saque-flotado",
      fundamental: "serve",
      level: "basic",
      tiktokUrl: TIKTOK,
      promo: "app",
      isFeatured: true,
      publishAt: "",
      isSlugLocked: false,
      texts: {
        es: {
          title: "Saque",
          achievement: "Llega",
          key1: "Uno",
          key2: "Dos",
          key3: "",
          commonError: "Prisa",
          practice: "Contra la pared",
        },
        en: { title: "" },
      },
    });
  });

  it("de un programado dice cuándo sale, en la hora de Colombia", async () => {
    setUp({
      status: "published",
      published_at: FUTURE,
      first_published_at: FUTURE,
    });

    await expect(open()).resolves.toMatchObject({
      state: "scheduled",
      publishAt: "2099-03-01T10:00",
      scheduledFor: { dateTime: FUTURE },
      isSlugLocked: false,
    });
  });

  it.each(["ready", "processing", "failed"] as const)(
    "muestra el video %s con lo que dice Bunny",
    async (status) => {
      setUp({ bunny_video_id: videoWithStatus(status) });

      await expect(open()).resolves.toMatchObject({
        video: { kind: "found", status },
      });
    },
  );

  it("muestra miniatura, duración y orientación del video listo", async () => {
    setUp();

    const { video } = await open();

    expect(video).toEqual({
      kind: "found",
      status: "ready",
      details: {
        durationSeconds: 47,
        orientation: "vertical",
        thumbnailUrl: `https://${TEST_ENV.BUNNY_STREAM_CDN_HOST}/${READY_VIDEO}/thumbnail.jpg`,
      },
    });
  });

  it("de un video procesando no inventa la duración", async () => {
    setUp({ bunny_video_id: videoWithStatus("processing") });

    await expect(open()).resolves.toMatchObject({
      video: { details: { durationSeconds: null } },
    });
  });

  it.each([
    [{ bunny_video_id: null }, "none"],
    [{ bunny_video_id: MISSING_ID }, "gone"],
  ])("con %j dice que el video está %s", async (changes, kind) => {
    setUp(changes);

    await expect(open()).resolves.toMatchObject({ video: { kind } });
  });

  it("si Bunny no responde lo dice y muestra lo guardado", async () => {
    bunny.isDown = true;
    setUp();

    await expect(open()).resolves.toMatchObject({
      video: {
        kind: "unavailable",
        details: { durationSeconds: 47, thumbnailUrl: THUMBNAIL },
      },
    });
  });

  it.each([MISSING_ID, "no-es-un-id"])(
    "un tip que no existe (%s) responde 404",
    async (tipId) => {
      setUp();

      await expect(open(tipId)).rejects.toMatchObject({
        init: { status: 404 },
      });
    },
  );
});

describe("editor de tips: guardar", () => {
  it("guarda textos, fundamento, nivel, TikTok y promo", async () => {
    const api = setUp();

    const answer = await save({
      "title.es": "  Saque en salto ",
      "achievement.es": "Pasa la red",
      "key1.es": "",
      "key2.es": "Lanza alto",
      "key3.es": "Golpea",
      "commonError.es": "Prisa\r\nDos",
      "practice.es": "Diez veces",
      "title.en": "Jump serve",
      fundamental: "attack",
      level: "advanced",
      tiktokUrl: ` ${TIKTOK} `,
      promo: "app",
    });

    expect(answer).toMatchObject({ status: 200, body: { status: "saved" } });
    expect(savedArgs(api)).toMatchObject({
      p_tip_id: TIP_ID,
      p_slug: "saque-flotado",
      p_fundamental: "attack",
      p_level: "advanced",
      p_tiktok_url: TIKTOK,
      p_promo: { type: "app" },
      p_publish: false,
      p_removed_locales: [],
      p_translations: [
        {
          locale: "es",
          title: "Saque en salto",
          achievement: "Pasa la red",
          keys: ["Lanza alto", "Golpea"],
          common_error: "Prisa\nDos",
          practice: "Diez veces",
        },
        {
          locale: "en",
          title: "Jump serve",
          achievement: null,
          keys: [],
          common_error: null,
          practice: null,
        },
      ],
    });
  });

  it("un idioma que se vacía se quita", async () => {
    const api = setUp();

    await save({ "title.es": "" });

    expect(savedArgs(api)).toMatchObject({
      p_translations: [],
      p_removed_locales: ["es", "en"],
    });
  });

  it("un borrador se guarda sin clasificar", async () => {
    const api = setUp();

    await save({ fundamental: "", level: "" });

    const args = savedArgs(api);
    expect(args.p_fundamental ?? null).toBeNull();
    expect(args.p_level ?? null).toBeNull();
  });

  it("un publicado conserva la fecha exacta si no se toca", async () => {
    const stored = "2026-01-10T15:00:42+00:00";
    const api = setUp({ ...PUBLISHED, published_at: stored });

    await save({ publishAt: "2026-01-10T10:00", "title.es": "Otro" });

    expect(savedArgs(api).p_published_at).toBe(stored);
  });

  it("si no cambia nada lo dice y no deja entrada", async () => {
    const api = setUp();

    const answer = await save();

    expect(answer.body.status).toBe("unchanged");
    expect(api.auditRows).toEqual([]);
  });

  it.each([
    ["title.es", 120],
    ["achievement.es", 200],
    ["key1.es", 120],
    ["key2.es", 120],
    ["key3.es", 120],
    ["commonError.es", 600],
    ["practice.es", 600],
    ["title.en", 120],
  ])("%s admite %i caracteres y no uno más", async (field, limit) => {
    const api = setUp();
    const base = { "title.en": "One" };

    const accepted = await save({ ...base, [field]: "🏐".repeat(limit) });
    const typed = "a".repeat(limit + 1);
    const rejected = await save({ ...base, [field]: typed });

    expect(accepted.body.status).toBe("saved");
    expect(rejected.status).toBe(400);
    expect(rejected.body.fieldErrors).toEqual({ [field]: "tooLong" });
    expect(rejected.body.values?.[field]).toBe(typed);
    expect(savedArgs(api)).toBeDefined();
  });

  it.each([
    "https://tiktok.com/@a/video/1",
    "https://vm.tiktok.com/ZMabc/",
    TIKTOK,
  ])("acepta el enlace %s", async (tiktokUrl) => {
    const api = setUp();

    await save({ tiktokUrl });

    expect(savedArgs(api).p_tiktok_url).toBe(tiktokUrl);
  });

  it.each([
    "https://youtube.com/watch?v=1",
    "https://nottiktok.com/@a",
    "https://tiktok.com.evil.test/@a",
    "http://www.tiktok.com/@a",
    "javascript:alert(1)",
    "https://usuario@tiktok.com/@a",
    "www.tiktok.com/@a",
    "tiktok",
  ])("rechaza el enlace %s en su campo", async (tiktokUrl) => {
    const api = setUp();

    const answer = await save({ tiktokUrl, "title.es": "Escrito" });

    expect(answer.status).toBe(400);
    expect(answer.body.fieldErrors).toEqual({ tiktokUrl: "invalidTiktok" });
    expect(answer.body.values).toMatchObject({
      tiktokUrl,
      "title.es": "Escrito",
    });
    expect(writes(api)).toBe(0);
  });

  it("un enlace de TikTok demasiado largo se rechaza", async () => {
    setUp();

    const answer = await save({ tiktokUrl: `${TIKTOK}${"1".repeat(500)}` });

    expect(answer.body.fieldErrors).toEqual({ tiktokUrl: "tooLong" });
  });

  it.each([
    "achievement.en",
    "key1.en",
    "key3.en",
    "commonError.en",
    "practice.en",
  ])("%s sin título se rechaza: la traducción va a medias", async (field) => {
    const api = setUp();

    const answer = await save({ [field]: "Half" });

    expect(answer.status).toBe(400);
    expect(answer.body.fieldErrors).toEqual({ "title.en": "titleRequired" });
    expect(answer.body.values?.[field]).toBe("Half");
    expect(writes(api)).toBe(0);
  });

  it.each([
    ["fundamental", "swimming"],
    ["level", "expert"],
    ["promo", "camp"],
  ])("un %s que no existe es un envío mal formado", async (field, value) => {
    const api = setUp();

    const answer = await save({ [field]: value });

    expect(answer.body.formError).toBe("malformed");
    expect(writes(api)).toBe(0);
  });

  it("un envío incompleto no borra nada", async () => {
    const api = setUp();
    const fields = formFields();
    delete fields["practice.en"];

    const answer = readAnswer(
      await editRoute.action(buildArgs(`/admin/tips/${TIP_ID}`, { fields })),
    );

    expect(answer.body.formError).toBe("malformed");
    expect(writes(api)).toBe(0);
  });

  it("una fecha que no existe se rechaza en su campo", async () => {
    setUp();

    const answer = await save({ publishAt: "2026-02-30T10:00" });

    expect(answer.body.fieldErrors).toEqual({ publishAt: "invalidDate" });
  });

  it.each([
    ["title.es", { "title.es": "" }, "publishNeedsTitle"],
    ["fundamental", { fundamental: "" }, "publishNeedsFundamental"],
    ["level", { level: "" }, "publishNeedsLevel"],
  ])(
    "un publicado no se queda sin %s",
    async (field, changes: Record<string, string>, error) => {
      const api = setUp(PUBLISHED);

      const answer = await save(changes);

      expect(answer.body.fieldErrors).toEqual({ [field]: error });
      expect(writes(api)).toBe(0);
    },
  );

  it("guarda aunque Bunny no responda", async () => {
    bunny.isDown = true;
    setUp(PUBLISHED);

    const answer = await save({ "title.es": "Otro" });

    expect(answer.body.status).toBe("saved");
  });

  it("un tip que no existe responde 404 sin escribir", async () => {
    const api = stubTipsApi();

    await expect(save()).rejects.toMatchObject({ init: { status: 404 } });
    expect(writes(api)).toBe(0);
  });

  it("un cambio de otra persona a mitad del guardado pide recargar", async () => {
    setUp(
      {},
      {
        saveError: {
          code: "23514",
          message: "tips_published_spanish_check: un tip publicado",
        },
      },
    );

    const answer = await save();

    expect(answer.body.formError).toBe("changed");
  });

  it("si la base falla no escribe en la bitácora", async () => {
    const api = setUp({}, { saveError: { code: "XX000", message: "se cayó" } });

    await expect(save()).rejects.toThrow(/se cayó/);
    expect(api.auditRows).toEqual([]);
  });
});

describe("editor de tips: publicar", () => {
  it.each([
    ["title.es", { "title.es": "" }, "publishNeedsTitle"],
    ["fundamental", { fundamental: "" }, "publishNeedsFundamental"],
    ["level", { level: "" }, "publishNeedsLevel"],
  ])(
    "sin %s lo marca en su campo",
    async (field, changes: Record<string, string>, error) => {
      const api = setUp();

      const answer = await publish(changes);

      expect(answer.status).toBe(400);
      expect(answer.body.fieldErrors).toEqual({ [field]: error });
      expect(writes(api)).toBe(0);
    },
  );

  it.each([
    ["sin video", null, "videoMissing"],
    ["procesando", videoWithStatus("processing"), "videoProcessing"],
    ["fallido", videoWithStatus("failed"), "videoFailed"],
    ["borrado en Bunny", MISSING_ID, "videoGone"],
  ])("con un video %s no publica", async (_case, videoId, error) => {
    const api = setUp({ bunny_video_id: videoId });

    const answer = await publish();

    expect(answer.body.fieldErrors).toEqual({ video: error });
    expect(writes(api)).toBe(0);
  });

  it("si Bunny no confirma el video no publica", async () => {
    bunny.isDown = true;
    const api = setUp();

    const answer = await publish();

    expect(answer.body.fieldErrors).toEqual({ video: "videoUnavailable" });
    expect(writes(api)).toBe(0);
  });

  it("marca todas las faltas de una vez y conserva lo escrito", async () => {
    setUp({ bunny_video_id: null });

    const answer = await publish({
      "title.es": "",
      fundamental: "",
      level: "",
      slug: "lo-escrito",
    });

    expect(answer.body.fieldErrors).toEqual({
      "title.es": "publishNeedsTitle",
      fundamental: "publishNeedsFundamental",
      level: "publishNeedsLevel",
      video: "videoMissing",
    });
    expect(answer.body.values?.slug).toBe("lo-escrito");
  });

  it("publica sin frase ni claves, ahora y con los datos del video", async () => {
    const api = setUp({ orientation: null, duration_seconds: null });

    const answer = await publish();

    expect(answer.body.status).toBe("published");
    const args = savedArgs(api);
    expect(args.p_publish).toBe(true);
    expect(args.p_published_at ?? null).toBeNull();
    expect(args.p_video).toEqual({
      bunny_video_id: READY_VIDEO,
      orientation: "vertical",
      duration_seconds: 47,
      thumbnail_url: `https://${TEST_ENV.BUNNY_STREAM_CDN_HOST}/${READY_VIDEO}/thumbnail.jpg`,
    });
  });

  it("si el video cambió mientras publicaba pide recargar", async () => {
    setUp(
      {},
      {
        saveError: { code: "23514", message: "tips_video_changed_check: no" },
      },
    );

    expect((await publish()).body.formError).toBe("changed");
  });
});

describe("editor de tips: programar", () => {
  it("con una fecha futura queda programado", async () => {
    const api = setUp();

    const answer = await publish({ publishAt: "2099-03-01T10:00" });

    expect(answer.body.status).toBe("scheduled");
    expect(savedArgs(api).p_published_at).toBe("2099-03-01T15:00:00.000Z");
  });

  it("con una fecha pasada queda publicado", async () => {
    const api = setUp();

    const answer = await publish({ publishAt: "2026-01-10T10:00" });

    expect(answer.body.status).toBe("published");
    expect(savedArgs(api).p_published_at).toBe("2026-01-10T15:00:00.000Z");
  });
});

describe("editor de tips: reprogramar", () => {
  it.each([
    ["procesando", videoWithStatus("processing"), "videoProcessing"],
    ["borrado en Bunny", MISSING_ID, "videoGone"],
  ])(
    "mover un publicado a una fecha futura con el video %s se rechaza",
    async (_case, videoId, error) => {
      const api = setUp({ ...PUBLISHED, bunny_video_id: videoId });

      const answer = await save({ publishAt: "2099-03-01T10:00" });

      expect(answer.body.fieldErrors).toEqual({ video: error });
      expect(writes(api)).toBe(0);
    },
  );

  it("si Bunny no confirma el video no lo reprograma", async () => {
    bunny.isDown = true;
    const api = setUp(PUBLISHED);

    const answer = await save({ publishAt: "2099-03-01T10:00" });

    expect(answer.body.fieldErrors).toEqual({ video: "videoUnavailable" });
    expect(writes(api)).toBe(0);
  });

  it("mover un programado a otra fecha futura también lo exige", async () => {
    setUp({
      status: "published",
      published_at: FUTURE,
      first_published_at: FUTURE,
      bunny_video_id: videoWithStatus("failed"),
    });

    const answer = await save({ publishAt: "2099-04-01T10:00" });

    expect(answer.body.fieldErrors).toEqual({ video: "videoFailed" });
  });

  it("con el video listo lo reprograma", async () => {
    const api = setUp(PUBLISHED);

    const answer = await save({ publishAt: "2099-03-01T10:00" });

    expect(answer.body.status).toBe("saved");
    expect(savedArgs(api).p_published_at).toBe("2099-03-01T15:00:00.000Z");
  });

  it("un programado se guarda sin tocar la fecha aunque Bunny no responda", async () => {
    bunny.isDown = true;
    setUp({
      status: "published",
      published_at: FUTURE,
      first_published_at: FUTURE,
    });

    const answer = await save({
      publishAt: "2099-03-01T10:00",
      "title.es": "Otro",
    });

    expect(answer.body.status).toBe("saved");
  });
});

describe("editor de tips: retirar", () => {
  it("retira un publicado en una sola escritura", async () => {
    const api = setUp(PUBLISHED);

    const answer = await retire();

    expect(answer.body.status).toBe("retired");
    expect(api.tipWrites.map(({ values }) => values)).toEqual([
      { status: "retired" },
    ]);
    expect(api.tipWrites[0]?.query.get("status")).toBe("eq.published");
  });

  it("de uno que no está publicado no cambia nada", async () => {
    const api = setUp({ status: "retired" });

    const answer = await retire();

    expect(answer.body.status).toBe("untouched");
    expect(api.auditRows).toEqual([]);
  });

  it("de uno que no existe responde 404", async () => {
    stubTipsApi();

    await expect(retire()).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("un retirado se vuelve a publicar", async () => {
    const api = setUp({
      status: "retired",
      published_at: PAST,
      first_published_at: PAST,
    });

    const answer = await publish({ publishAt: "2026-01-10T10:00" });

    expect(answer.body.status).toBe("published");
    expect(savedArgs(api).p_published_at).toBe(PAST);
  });

  it("no existe una acción de borrar", () => {
    const tipPages = PANEL_ADMIN_PAGES.map(({ id }) => id).filter((id) =>
      id.startsWith("adminTip"),
    );

    expect(tipPages).toEqual([
      "adminTips",
      "adminTipNew",
      "adminTipImport",
      "adminTip",
      "adminTipPublish",
      "adminTipRetire",
      "adminTipFeature",
      "adminTipClassify",
      "adminTipListPublish",
    ]);
  });
});

describe("editor de tips: destacado", () => {
  it("destaca en una sola operación de la base", async () => {
    const api = setUp({}, { previousFeaturedId: OTHER_ID });

    const answer = await feature("true");

    expect(answer.body.status).toBe("featured");
    expect(api.tipCalls.map(({ name, args }) => [name, args])).toEqual([
      ["set_featured_tip", { p_tip_id: TIP_ID }],
    ]);
    expect(api.tipWrites).toEqual([]);
  });

  it("de uno que ya lo era no cambia nada", async () => {
    const api = setUp({}, { previousFeaturedId: TIP_ID });

    expect((await feature("true")).body.status).toBe("untouched");
    expect(api.auditRows).toEqual([]);
  });

  it("quita el destacado", async () => {
    const api = setUp({ is_featured: true });

    const answer = await feature("false");

    expect(answer.body.status).toBe("unfeatured");
    expect(api.tipWrites.map(({ values }) => values)).toEqual([
      { is_featured: false },
    ]);
  });

  it("quitárselo a uno que no lo tiene no cambia nada", async () => {
    const api = setUp();

    expect((await feature("false")).body.status).toBe("untouched");
    expect(api.auditRows).toEqual([]);
  });

  it("de uno que no existe responde 404", async () => {
    setUp({}, { saveError: { code: "P0002", message: "el tip no existe" } });

    await expect(feature("true")).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("un valor que no se entiende se rechaza", async () => {
    const api = setUp();

    const answer = await feature("quizas");

    expect(answer.status).toBe(400);
    expect(writes(api)).toBe(0);
  });
});

describe("editor de tips: dirección", () => {
  it("se cambia mientras el tip no se haya publicado", async () => {
    const api = setUp();

    await save({ slug: "saque-nuevo" });

    expect(savedArgs(api).p_slug).toBe("saque-nuevo");
  });

  it("después de la primera publicación queda fija", async () => {
    const api = setUp({
      status: "retired",
      published_at: PAST,
      first_published_at: PAST,
    });

    await expect(open()).resolves.toMatchObject({ isSlugLocked: true });
    const answer = await save({ slug: "otra" });

    expect(answer.body.fieldErrors).toEqual({ slug: "slugLocked" });
    expect(writes(api)).toBe(0);
  });

  it.each([
    ["", "required"],
    ["Saque Flotado", "invalidSlug"],
    ["saque_flotado", "invalidSlug"],
    ["recepción", "invalidSlug"],
    ["saque--flotado", "invalidSlug"],
    ["-saque", "invalidSlug"],
    ["saque/flotado", "invalidSlug"],
    ["a".repeat(121), "tooLong"],
  ])("rechaza %j en su campo", async (slug, error) => {
    const api = setUp();

    const answer = await save({ slug });

    expect(answer.body.fieldErrors).toEqual({ slug: error });
    expect(answer.body.values?.slug).toBe(slug);
    expect(writes(api)).toBe(0);
  });

  it("una dirección heredada más larga se conserva si no se toca", async () => {
    const slug = `${"a".repeat(120)}-2`;
    setUp({ slug });

    expect((await save({ slug, "title.es": "Otro" })).body.status).toBe(
      "saved",
    );
  });

  it.each([
    ["23505", "tips_slug_key", "slugTaken"],
    ["23514", "tips_slug_locked_check", "slugLocked"],
  ])("el rechazo %s de la base va al campo", async (code, rule, error) => {
    const api = setUp(
      {},
      { saveError: { code, message: `violates "${rule}"` } },
    );

    const answer = await save({ slug: "de-otro" });

    expect(answer.status).toBe(400);
    expect(answer.body.fieldErrors).toEqual({ slug: error });
    expect(api.auditRows).toEqual([]);
  });
});

describe("editor de tips: bitácora", () => {
  interface Entry {
    readonly action: string;
    readonly entity: string;
    readonly entity_id: string;
    readonly actor_id: string;
    readonly details: {
      readonly before: Record<string, unknown>;
      readonly after: Record<string, unknown>;
    };
  }

  function onlyEntry(api: FakeTipsApi): Entry {
    expect(api.auditRows).toHaveLength(1);
    return api.auditRows[0] as Entry;
  }

  it("guardar deja su entrada sin copiar los textos largos", async () => {
    const api = setUp();
    const long = "Texto largo que no va a la bitácora";

    await save({
      "title.es": "Nuevo",
      "achievement.es": `${long} 1`,
      "key1.es": `${long} 2`,
      "commonError.es": `${long} 3`,
      "practice.es": `${long} 4`,
    });

    const entry = onlyEntry(api);
    expect(entry).toMatchObject({
      action: "tip.update",
      entity: "tip",
      entity_id: TIP_ID,
      actor_id: expect.any(String),
      details: {
        before: { titles: { es: "Saque flotado" }, edited_texts: [] },
        after: {
          titles: { es: "Nuevo" },
          edited_texts: [
            "es.achievement",
            "es.keys",
            "es.common_error",
            "es.practice",
          ],
        },
      },
    });
    expect(JSON.stringify(entry)).not.toContain(long);
  });

  it("un cambio solo de texto largo también queda", async () => {
    const api = setUp();

    await save({ "practice.es": "Otra práctica" });

    expect(onlyEntry(api).details.after).toEqual({
      edited_texts: ["es.practice"],
    });
  });

  it.each([
    ["publicar", {}, "published"],
    ["programar", { publishAt: "2099-03-01T10:00" }, "scheduled"],
  ])("%s deja su entrada", async (_case, changes, state) => {
    const api = setUp();

    await publish(changes);

    expect(onlyEntry(api)).toMatchObject({
      action: "tip.publish",
      entity_id: TIP_ID,
      details: { before: { state: "draft" }, after: { state } },
    });
  });

  it("retirar deja su entrada", async () => {
    const api = setUp(PUBLISHED);

    await retire();

    expect(onlyEntry(api)).toMatchObject({
      action: "tip.retire",
      details: {
        before: { state: "published" },
        after: { state: "retired" },
      },
    });
  });

  it("destacar deja su entrada con el que lo era", async () => {
    const api = setUp({}, { previousFeaturedId: OTHER_ID });

    await feature("true");

    expect(onlyEntry(api)).toMatchObject({
      action: "tip.feature",
      entity_id: TIP_ID,
      details: {
        before: { featured_tip_id: OTHER_ID },
        after: { featured_tip_id: TIP_ID },
      },
    });
  });

  it("quien no es admin no escribe nada", async () => {
    const api = setUp({}, { profile: { ...ADMIN_PROFILE, role: "staff" } });

    for (const send of [save, publish, retire]) {
      await expect(send()).rejects.toBeDefined();
    }
    await expect(feature("true")).rejects.toBeDefined();
    expect(writes(api)).toBe(0);
    expect(api.auditRows).toEqual([]);
  });
});
