import { randomUUID } from "node:crypto";

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";

import { connectToLocalDatabase, type Database } from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import {
  createTestSession,
  deleteTestSessionUser,
  toCookieHeader,
  type TestSession,
} from "~/testing/local-session";
import {
  readLocalSupabaseStatus,
  type LocalSupabaseStatus,
} from "~/testing/local-supabase-status";

// Lo que la base garantiza al importar videos de Bunny (#155): un video, un
// tip, y direcciones que no chocan.

type SessionModule = typeof import("~/lib/supabase/session-client.server");

type VideoArgument = Record<string, string | number | null>;

interface ImportAnswer {
  readonly created: readonly { id: string; bunny_video_id: string }[];
  readonly existing: readonly string[];
}

describeIntegration("importar de bunny: un video, un tip", () => {
  let status: LocalSupabaseStatus;
  let database: Database;
  let sessionModule: SessionModule;
  let admin: TestSession;
  let otherAdmin: TestSession;
  let buyer: TestSession;
  /** Va en los títulos y las direcciones de la prueba en curso. */
  let mark: string;

  function clientOf(
    session: TestSession,
  ): ReturnType<SessionModule["createSessionSupabaseClient"]>["client"] {
    const request = new Request("http://localhost/admin", {
      headers: { Cookie: toCookieHeader(session.cookies) },
    });
    return sessionModule.createSessionSupabaseClient(request).client;
  }

  function buildVideo(videoId: string, title = `Saque ${mark}`): VideoArgument {
    return {
      bunny_video_id: videoId,
      title,
      slug: `saque-${mark}`,
      orientation: "horizontal",
      duration_seconds: 62,
      thumbnail_url: `https://videos-de-prueba.b-cdn.net/${videoId}/t.jpg`,
    };
  }

  async function importAs(
    session: TestSession,
    videos: readonly VideoArgument[],
  ): Promise<ImportAnswer> {
    const { data, error } = await clientOf(session).rpc("import_tips", {
      p_videos: [...videos],
    });
    if (error !== null) throw new Error(error.message, { cause: error });
    return data as unknown as ImportAnswer;
  }

  function readTips(): Promise<
    {
      slug: string;
      bunny_video_id: string;
      status: string;
      orientation: string | null;
      duration_seconds: number | null;
      thumbnail_url: string | null;
      title: string;
    }[]
  > {
    return database`
      select tip.slug, tip.bunny_video_id, tip.status, tip.orientation,
        tip.duration_seconds, tip.thumbnail_url, spanish.title
      from public.tips as tip
      join public.tip_translations as spanish
        on spanish.tip_id = tip.id and spanish.locale = 'es'
      where tip.slug like ${`saque-${mark}%`}
      order by tip.slug
    `;
  }

  // El entorno del servidor se lee al cargar sus módulos: se importan después
  // de apuntar las variables a la base local.
  beforeAll(async () => {
    status = readLocalSupabaseStatus();
    vi.stubEnv("SUPABASE_URL", status.API_URL);
    vi.stubEnv("SUPABASE_ANON_KEY", status.PUBLISHABLE_KEY);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", status.SECRET_KEY);
    sessionModule = await import("~/lib/supabase/session-client.server");
    database = connectToLocalDatabase();
    admin = await createTestSession(status, { role: "admin" });
    otherAdmin = await createTestSession(status, { role: "admin" });
    buyer = await createTestSession(status, { role: "buyer" });
  });

  beforeEach(() => {
    mark = randomUUID().slice(0, 8);
  });

  afterEach(async () => {
    await database`delete from public.tips where slug like ${`saque-${mark}%`}`;
  });

  afterAll(async () => {
    for (const session of [admin, otherAdmin, buyer]) {
      await deleteTestSessionUser(status, session.userId);
    }
    await database.end();
    vi.unstubAllEnvs();
  });

  it("crea un borrador con el video, sus datos y el título en español", async () => {
    const videoId = randomUUID();

    const answer = await importAs(admin, [buildVideo(videoId)]);

    expect(answer).toMatchObject({
      created: [{ bunny_video_id: videoId }],
      existing: [],
    });
    expect(await readTips()).toEqual([
      {
        slug: `saque-${mark}`,
        bunny_video_id: videoId,
        status: "draft",
        orientation: "horizontal",
        duration_seconds: 62,
        thumbnail_url: `https://videos-de-prueba.b-cdn.net/${videoId}/t.jpg`,
        title: `Saque ${mark}`,
      },
    ]);
  });

  it("acepta un video sin duración, orientación ni miniatura", async () => {
    await importAs(admin, [
      {
        ...buildVideo(randomUUID()),
        orientation: null,
        duration_seconds: null,
        thumbnail_url: null,
      },
    ]);

    expect(await readTips()).toMatchObject([
      { orientation: null, duration_seconds: null, thumbnail_url: null },
    ]);
  });

  it("dos títulos iguales no chocan, tampoco con un tip que ya estaba", async () => {
    await importAs(admin, [buildVideo(randomUUID())]);

    await importAs(admin, [buildVideo(randomUUID()), buildVideo(randomUUID())]);

    expect((await readTips()).map(({ slug }) => slug)).toEqual([
      `saque-${mark}`,
      `saque-${mark}-2`,
      `saque-${mark}-3`,
    ]);
  });

  it("un video que ya es un tip no se duplica y vuelve como existente", async () => {
    const videoId = randomUUID();
    const freshId = randomUUID();
    await importAs(admin, [buildVideo(videoId)]);

    const answer = await importAs(admin, [
      buildVideo(videoId),
      buildVideo(freshId),
    ]);

    expect(answer.existing).toEqual([videoId]);
    expect(answer.created).toMatchObject([{ bunny_video_id: freshId }]);
    expect(await readTips()).toHaveLength(2);
  });

  it("dos importaciones simultáneas del mismo video dejan un solo tip", async () => {
    const videoIds = Array.from({ length: 20 }, () => randomUUID());
    const videos = videoIds.map((videoId) => buildVideo(videoId));

    const answers = await Promise.all([
      importAs(admin, videos),
      importAs(otherAdmin, [...videos].reverse()),
    ]);

    expect(await readTips()).toHaveLength(videoIds.length);
    const created = answers.flatMap((answer) => answer.created);
    const existing = answers.flatMap((answer) => answer.existing);
    expect(created.map((tip) => tip.bunny_video_id).sort()).toEqual(
      [...videoIds].sort(),
    );
    expect([...existing].sort()).toEqual([...videoIds].sort());
  });

  it("si un video de la tanda no cumple las reglas, no crea ninguno", async () => {
    await expect(
      importAs(admin, [
        buildVideo(randomUUID()),
        buildVideo(randomUUID(), "   "),
      ]),
    ).rejects.toThrow(/title/);

    expect(await readTips()).toEqual([]);
  });

  it("entrega los ids de los videos que ya son un tip", async () => {
    const videoId = randomUUID();
    await importAs(admin, [buildVideo(videoId)]);

    const { data } = await clientOf(admin).rpc("list_imported_video_ids");

    expect(data).toContain(videoId);
  });

  it("la base no deja importar a un comprador", async () => {
    await expect(importAs(buyer, [buildVideo(randomUUID())])).rejects.toThrow(
      /admin/,
    );

    expect(await readTips()).toEqual([]);
  });

  it("sin sesión no se pueden llamar las funciones", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(status.API_URL, status.PUBLISHABLE_KEY);

    const imported = await anon.rpc("import_tips", { p_videos: [] });
    const listed = await anon.rpc("list_imported_video_ids");

    expect(imported.error?.code).toBe("42501");
    expect(listed.error?.code).toBe("42501");
  });
});
