import { randomUUID } from "node:crypto";

import { RouterContextProvider } from "react-router";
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
import { createTipRows, daysFromNow, type TipRows } from "~/testing/tip-rows";

// Los tips de este archivo llevan esta marca en su título y en su dirección,
// para encontrarlos y borrarlos sin tocar otros.
const SLUG_PREFIX = "prueba-panel-tips";

type Modules = {
  readonly listRoute: typeof import("~/routes/panel/tips");
  readonly newRoute: typeof import("~/routes/panel/tip-new");
  readonly editRoute: typeof import("~/routes/panel/tip-edit");
  readonly panel: typeof import("~/lib/panel/panel-middleware.server");
  readonly session: typeof import("~/lib/supabase/session-client.server");
};

type ListView = Awaited<ReturnType<Modules["listRoute"]["loader"]>>;

// El entorno del servidor se lee al cargar sus módulos: se importan después
// de apuntar las variables a la base local.
async function loadModules(status: LocalSupabaseStatus): Promise<Modules> {
  vi.stubEnv("SUPABASE_URL", status.API_URL);
  vi.stubEnv("SUPABASE_ANON_KEY", status.PUBLISHABLE_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", status.SECRET_KEY);
  return {
    listRoute: await import("~/routes/panel/tips"),
    newRoute: await import("~/routes/panel/tip-new"),
    editRoute: await import("~/routes/panel/tip-edit"),
    panel: await import("~/lib/panel/panel-middleware.server"),
    session: await import("~/lib/supabase/session-client.server"),
  };
}

describeIntegration("tips del panel contra la base local", () => {
  let status: LocalSupabaseStatus;
  let database: Database;
  let modules: Modules;
  let tips: TipRows;
  let admin: TestSession;
  let buyer: TestSession;
  let staff: TestSession;
  /** Va en los títulos de la prueba en curso: la búsqueda la aísla. */
  let mark: string;

  function buildArgs<Args>(
    session: TestSession,
    {
      path = "/admin/tips",
      fields,
      tipId,
    }: {
      path?: string;
      fields?: Record<string, string>;
      tipId?: string;
    } = {},
  ): Args {
    const request = new Request(`http://localhost${path}`, {
      method: fields === undefined ? "GET" : "POST",
      headers: { Cookie: toCookieHeader(session.cookies) },
      body: fields === undefined ? undefined : new URLSearchParams(fields),
    });
    const context = new RouterContextProvider();
    context.set(
      modules.panel.panelSessionContext,
      modules.session.createSessionSupabaseClient(request),
    );
    return { request, context, params: { tipId } } as unknown as Args;
  }

  function clientOf(
    session: TestSession,
  ): ReturnType<Modules["session"]["createSessionSupabaseClient"]>["client"] {
    const request = new Request("http://localhost/admin", {
      headers: { Cookie: toCookieHeader(session.cookies) },
    });
    return modules.session.createSessionSupabaseClient(request).client;
  }

  function list(search: Record<string, string> = {}): Promise<ListView> {
    const query = new URLSearchParams({ buscar: mark, ...search });
    return modules.listRoute.loader(
      buildArgs(admin, { path: `/admin/tips?${query.toString()}` }),
    );
  }

  async function create(title: string): Promise<string> {
    const response = (await modules.newRoute.action(
      buildArgs(admin, { fields: { title } }),
    )) as Response;
    const location = response.headers.get("Location") ?? "";
    return location.split("/").at(-1) ?? "";
  }

  function seed(
    title: string,
    changes: Parameters<TipRows["insert"]>[0] = {},
  ): ReturnType<TipRows["insert"]> {
    return tips.insert({
      translations: { es: { title: `${title} ${mark}` } },
      ...changes,
    });
  }

  function titlesOf({ rows }: ListView): (string | null)[] {
    return rows.map(({ title }) => title?.replace(` ${mark}`, "") ?? null);
  }

  /** Los cuatro estados, del más reciente al más antiguo. */
  async function seedEveryState(): Promise<void> {
    await seed("Publicado", { publishedAt: daysFromNow(-3) });
    await seed("Programado", {
      publishedAt: daysFromNow(3),
      fundamental: "reception",
    });
    await seed("Retirado", {
      status: "retired",
      publishedAt: daysFromNow(-5),
      fundamental: "reception",
    });
    await seed("Borrador", {
      status: "draft",
      publishedAt: null,
      fundamental: null,
      level: null,
      bunnyVideoId: null,
    });
  }

  beforeAll(async () => {
    status = readLocalSupabaseStatus();
    database = connectToLocalDatabase();
    modules = await loadModules(status);
    tips = createTipRows(database, SLUG_PREFIX);
    admin = await createTestSession(status, { role: "admin" });
    buyer = await createTestSession(status, { role: "buyer" });
    staff = await createTestSession(status, { role: "staff" });
  });

  beforeEach(() => {
    mark = randomUUID().slice(0, 8);
  });

  afterEach(async () => {
    await tips.removeAll();
    await database`
      delete from public.tips as tip
      using public.tip_translations as translation
      where translation.tip_id = tip.id
        and translation.title like ${`%${mark}%`}
    `;
  });

  afterAll(async () => {
    await deleteTestSessionUser(status, admin.userId);
    await deleteTestSessionUser(status, buyer.userId);
    await deleteTestSessionUser(status, staff.userId);
    await database.end();
    vi.unstubAllEnvs();
  });

  it("lista los cuatro estados del más reciente al más antiguo", async () => {
    await seedEveryState();

    const view = await list();

    expect(titlesOf(view)).toEqual([
      "Programado",
      "Borrador",
      "Publicado",
      "Retirado",
    ]);
    expect(view.rows.map(({ state }) => state)).toEqual([
      "scheduled",
      "draft",
      "published",
      "retired",
    ]);
    expect(view.rows[1]).toMatchObject({
      fundamental: null,
      level: null,
      isMissingEnglish: true,
    });
  });

  it("no avisa del inglés en el que lo tiene", async () => {
    await seed("Bilingüe", {
      translations: {
        es: { title: `Bilingüe ${mark}` },
        en: { title: "Bilingual" },
      },
    });

    const { rows } = await list();

    expect(rows.map(({ isMissingEnglish }) => isMissingEnglish)).toEqual([
      false,
    ]);
  });

  it.each([
    ["draft", ["Borrador"]],
    ["published", ["Publicado"]],
    ["scheduled", ["Programado"]],
    ["retired", ["Retirado"]],
  ])("el filtro de estado %s", async (state, expected) => {
    await seedEveryState();

    expect(titlesOf(await list({ estado: state }))).toEqual(expected);
  });

  it("combina el estado y el fundamento", async () => {
    await seedEveryState();

    expect(titlesOf(await list({ fundamento: "reception" }))).toEqual([
      "Programado",
      "Retirado",
    ]);
    expect(
      titlesOf(await list({ fundamento: "reception", estado: "retired" })),
    ).toEqual(["Retirado"]);
  });

  it.each(["recepcion", "RECEPCIÓN", "Recepción".normalize("NFD")])(
    "busca %j por título sin distinguir mayúsculas ni tildes",
    async (typed) => {
      await seed("Recepción");
      await seed("Saque");

      const view = await list({ buscar: `${typed} ${mark}` });

      expect(titlesOf(view)).toEqual(["Recepción"]);
    },
  );

  it("lo buscado es texto: no hay comodines", async () => {
    await seed("Saque");

    expect((await list({ buscar: `S%que ${mark}` })).total).toBe(0);
    expect((await list({ buscar: `S_que ${mark}` })).total).toBe(0);
  });

  it("pagina de 50 en 50", async () => {
    await database`
      with created as (
        insert into public.tips (slug, created_at)
        select ${`${SLUG_PREFIX}-${mark}-`} || n,
          now() - make_interval(mins => n)
        from generate_series(1, 53) as n
        returning id, slug
      )
      insert into public.tip_translations (tip_id, locale, title)
      select id, 'es', ${`${mark} `} || split_part(slug, '-', 5)
      from created
    `;

    const first = await list();
    const second = await list({ pagina: "2" });

    expect(first).toMatchObject({ total: 53, pageCount: 2 });
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0]?.title).toBe(`${mark} 1`);
    expect(second.rows.map(({ title }) => title)).toEqual(
      [51, 52, 53].map((n) => `${mark} ${n}`),
    );
  });

  it("crea un borrador sin video, con su entrada en la bitácora", async () => {
    const tipId = await create(`Saque flotado ${mark}`);

    await expect(
      modules.editRoute.loader(buildArgs(admin, { tipId })),
    ).resolves.toMatchObject({
      texts: { es: { title: `Saque flotado ${mark}` } },
      slug: `saque-flotado-${mark}`,
      state: "draft",
      video: { kind: "none" },
    });
    expect((await list()).rows).toMatchObject([
      { state: "draft", thumbnailUrl: null, fundamental: null, level: null },
    ]);
    const entries = await database<{ action: string }[]>`
      select action from public.audit_log where entity_id = ${tipId}
    `;
    expect(entries.map(({ action }) => action)).toEqual(["tip.create"]);
  });

  it("dos tips con el mismo título no chocan: el siguiente lleva sufijo", async () => {
    const ids = [];
    for (let count = 0; count < 3; count += 1) {
      ids.push(await create(`Bloqueo ${mark}`));
    }

    const rows = await database<{ id: string; slug: string }[]>`
      select id, slug from public.tips where id in ${database(ids)}
    `;
    const slugs = ids.map((id) => rows.find((row) => row.id === id)?.slug);
    expect(slugs).toEqual([
      `bloqueo-${mark}`,
      `bloqueo-${mark}-2`,
      `bloqueo-${mark}-3`,
    ]);
  });

  it("dos creaciones a la vez con el mismo título reciben direcciones distintas", async () => {
    await Promise.all([create(`Ataque ${mark}`), create(`Ataque ${mark}`)]);

    const rows = await database<{ slug: string }[]>`
      select slug from public.tips where slug like ${`ataque-${mark}%`}
      order by slug
    `;
    expect(rows.map(({ slug }) => slug)).toEqual([
      `ataque-${mark}`,
      `ataque-${mark}-2`,
    ]);
  });

  it("la base no deja crear a un comprador", async () => {
    const { error } = await clientOf(buyer).rpc("create_tip", {
      p_title: `Intruso ${mark}`,
      p_slug: `intruso-${mark}`,
    });

    expect(error?.code).toBe("42501");
    expect((await list()).total).toBe(0);
  });

  it.each(["un comprador", "el staff"])(
    "%s con sesión solo ve por la lista del panel lo que ya es público",
    async (who) => {
      await seedEveryState();
      const draft = await seed("Oculto", {
        status: "draft",
        publishedAt: null,
      });
      const client = clientOf(who === "el staff" ? staff : buyer);

      const listed = await client.rpc("search_panel_tips", { p_query: mark });
      const byId = await client.rpc("search_panel_tips", {
        p_tip_id: draft.id,
      });

      expect(listed.data?.map(({ title_es }) => title_es)).toEqual([
        `Publicado ${mark}`,
      ]);
      expect(byId.data).toEqual([]);
    },
  );

  it("un retirado antes de salir se fecha por su creación", async () => {
    await seed("Nunca salió", {
      status: "retired",
      publishedAt: daysFromNow(3),
    });
    await seed("Programado", { publishedAt: daysFromNow(1) });

    const view = await list();

    expect(titlesOf(view)).toEqual(["Programado", "Nunca salió"]);
    expect(view.rows[1]).toMatchObject({
      state: "retired",
      dateKind: "created",
    });
  });

  it("un borrador con fecha puesta se fecha por su creación", async () => {
    await seed("Con fecha", {
      status: "draft",
      publishedAt: daysFromNow(3),
    });

    const { rows } = await list();

    expect(rows).toMatchObject([{ state: "draft", dateKind: "created" }]);
    expect(Date.parse(rows[0]?.dateTime ?? "")).toBeLessThan(
      daysFromNow(1).getTime(),
    );
  });

  it("sin sesión no se pueden llamar las funciones del panel", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(status.API_URL, status.PUBLISHABLE_KEY);

    const search = await anon.rpc("search_panel_tips");
    const created = await anon.rpc("create_tip", {
      p_title: "Intruso",
      p_slug: `intruso-${mark}`,
    });

    expect(search.error?.code).toBe("42501");
    expect(created.error?.code).toBe("42501");
  });
});
