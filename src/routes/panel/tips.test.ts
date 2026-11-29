import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PANEL_ADMIN_PAGES } from "~/lib/i18n/panel-pages";
import {
  panelMemberContext,
  panelSessionContext,
  requireAdmin,
  requirePanelMember,
} from "~/lib/panel/panel-middleware.server";
import { createSessionSupabaseClient } from "~/lib/supabase/session-client.server";
import {
  ADMIN_PROFILE,
  buildSessionCookie,
  FAKE_USER_ID,
} from "~/testing/fake-supabase";
import {
  FAKE_CREATED_TIP_ID,
  stubTipsApi,
  type FakePanelTipRow,
  type FakeTipsApi,
  type FakeTipsCall,
} from "~/testing/fake-tips-api";

import { TEST_ENV } from "../../../tests/support/test-env";
import { loader as loadTip } from "./tip-edit";
import { action as createTip } from "./tip-new";
import { loader as loadList } from "./tips";

const FIRST_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_ID = "22222222-2222-4222-8222-222222222222";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const TITLE_LIMIT = 120;
const PAGE_SIZE = 50;

function tipRow(changes: Partial<FakePanelTipRow> = {}): FakePanelTipRow {
  return {
    id: FIRST_ID,
    slug: "saque-flotado",
    title_es: "Saque flotado",
    has_english: true,
    thumbnail_url: "https://miniaturas.prueba.volleytip.test/uno.jpg",
    fundamental: "serve",
    level: "basic",
    state: "published",
    published_at: "2026-11-20T15:00:00+00:00",
    listed_at: "2026-11-20T15:00:00+00:00",
    ...changes,
  };
}

const DRAFT = tipRow({
  id: SECOND_ID,
  slug: "sin-clasificar",
  title_es: null,
  has_english: false,
  thumbnail_url: null,
  fundamental: null,
  level: null,
  state: "draft",
  published_at: null,
  listed_at: "2026-11-18T12:00:00+00:00",
});

function buildRequestArgs<Args>(
  path: string,
  {
    fields,
    tipId,
    cookie = buildSessionCookie(TEST_ENV.SUPABASE_URL),
  }: {
    fields?: Record<string, string>;
    tipId?: string;
    cookie?: string;
  } = {},
): Args {
  const request = new Request(`http://localhost${path}`, {
    method: fields === undefined ? "GET" : "POST",
    headers: { Cookie: cookie },
    body: fields === undefined ? undefined : new URLSearchParams(fields),
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  return { request, context, params: { tipId } } as unknown as Args;
}

function list(path = "/admin/tips"): ReturnType<typeof loadList> {
  return loadList(buildRequestArgs(path));
}

function submitNew(
  fields: Record<string, string>,
  path = "/admin/tips/nuevo",
): ReturnType<typeof createTip> {
  return createTip(buildRequestArgs(path, { fields }));
}

function listCalls(api: FakeTipsApi): readonly FakeTipsCall[] {
  return api.tipCalls.filter(({ name }) => name === "search_panel_tips");
}

/** El estado y el cuerpo de lo que responde un `action`. */
function readResult(result: unknown): { status: number; body: unknown } {
  const { data, init } = result as {
    data?: unknown;
    init?: ResponseInit | null;
  };
  return { status: init?.status ?? 200, body: data };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tips del panel: lista", () => {
  it("entrega las filas en el orden de la base, con sus columnas", async () => {
    stubTipsApi({ tips: [tipRow(), DRAFT] });

    const { rows } = await list();

    expect(rows).toEqual([
      {
        id: FIRST_ID,
        title: "Saque flotado",
        thumbnailUrl: "https://miniaturas.prueba.volleytip.test/uno.jpg",
        fundamental: "serve",
        level: "basic",
        state: "published",
        isMissingEnglish: false,
        dateKind: "published",
        dateTime: "2026-11-20T15:00:00+00:00",
        date: "20/11/26",
      },
      {
        id: SECOND_ID,
        title: null,
        thumbnailUrl: null,
        fundamental: null,
        level: null,
        state: "draft",
        isMissingEnglish: true,
        dateKind: "created",
        dateTime: "2026-11-18T12:00:00+00:00",
        date: "18/11/26",
      },
    ]);
  });

  it("pide a la base del más reciente al más antiguo", async () => {
    const api = stubTipsApi({ tips: [tipRow()] });

    await list();

    const [, rows] = listCalls(api);
    expect(rows?.query.get("order")).toBe("listed_at.desc,id.asc");
  });

  it("de uno programado dice cuándo sale, con la hora de Colombia", async () => {
    stubTipsApi({
      tips: [
        tipRow({
          state: "scheduled",
          published_at: "2027-01-05T15:30:00+00:00",
          listed_at: "2027-01-05T15:30:00+00:00",
        }),
      ],
    });

    const { rows } = await list("/en/admin/tips");

    expect(rows[0]).toMatchObject({
      state: "scheduled",
      dateKind: "scheduled",
    });
    expect(rows[0]?.date).toContain("10:30");
  });

  it("de un retirado dice cuándo se publicó", async () => {
    stubTipsApi({ tips: [tipRow({ state: "retired" })] });

    const { rows } = await list();

    expect(rows[0]).toMatchObject({ state: "retired", dateKind: "published" });
  });

  it("falla con claridad si la base falla", async () => {
    stubTipsApi({ tipsFailureStatus: 500 });

    await expect(list()).rejects.toThrow(/tips/);
  });

  it("falla si la base devuelve un estado que el panel no conoce", async () => {
    stubTipsApi({ tips: [tipRow({ state: "archivado" })] });

    await expect(list()).rejects.toThrow(/saque-flotado/);
  });
});

describe("tips del panel: filtros", () => {
  it("combina estado, fundamento y búsqueda al contar y al leer", async () => {
    const api = stubTipsApi({ tips: [tipRow()] });

    const view = await list(
      "/admin/tips?estado=scheduled&fundamento=reception&buscar=%20recepci%C3%B3n%20",
    );

    expect(view.query).toEqual({
      state: "scheduled",
      fundamental: "reception",
      search: "recepción",
      page: 1,
    });
    expect(listCalls(api)).toHaveLength(2);
    for (const { args } of listCalls(api)) {
      expect(args).toMatchObject({
        p_state: "scheduled",
        p_fundamental: "reception",
        p_query: "recepción",
      });
    }
  });

  it("ignora un valor inválido en la dirección", async () => {
    const api = stubTipsApi({ tips: [tipRow()] });

    const view = await list(
      "/admin/tips?estado=borrado&fundamento=saque&pagina=-3",
    );

    expect(view.query).toEqual({
      state: null,
      fundamental: null,
      search: "",
      page: 1,
    });
    for (const { args } of listCalls(api)) {
      expect(args).not.toHaveProperty("p_state");
      expect(args).not.toHaveProperty("p_fundamental");
      expect(args).not.toHaveProperty("p_query");
    }
  });

  it("recorta una búsqueda larga y quita los caracteres de control", async () => {
    stubTipsApi();

    const { query } = await list(`/admin/tips?buscar=%00${"a".repeat(150)}`);

    expect(query.search).toBe("a".repeat(100));
  });

  it("pagina de 50 en 50 en la base y conserva los filtros en los enlaces", async () => {
    const api = stubTipsApi({ tips: [tipRow()], total: 120 });

    const view = await list("/admin/tips?estado=draft&pagina=2");

    const [, rows] = listCalls(api);
    expect(rows?.query.get("offset")).toBe(String(PAGE_SIZE));
    expect(rows?.query.get("limit")).toBe(String(PAGE_SIZE));
    expect(view).toMatchObject({
      total: 120,
      page: 2,
      pageCount: 3,
      previousHref: "/admin/tips?estado=draft",
      nextHref: "/admin/tips?estado=draft&pagina=3",
    });
  });

  it("una página más allá del final muestra la última", async () => {
    const api = stubTipsApi({ tips: [tipRow()], total: 60 });

    const view = await list("/en/admin/tips?pagina=9");

    expect(view).toMatchObject({
      page: 2,
      pageCount: 2,
      previousHref: "/en/admin/tips",
      nextHref: null,
    });
    expect(listCalls(api)[1]?.query.get("offset")).toBe(String(PAGE_SIZE));
  });

  it("sin resultados no pide filas", async () => {
    const api = stubTipsApi();

    const view = await list("/admin/tips?estado=retired");

    expect(view).toMatchObject({ rows: [], total: 0, pageCount: 1 });
    expect(listCalls(api).map(({ method }) => method)).toEqual(["HEAD"]);
  });
});

describe("tips del panel: crear", () => {
  it.each([
    ["/admin/tips/nuevo", `/admin/tips/${FAKE_CREATED_TIP_ID}`],
    ["/en/admin/tips/new", `/en/admin/tips/${FAKE_CREATED_TIP_ID}`],
  ])("desde %s crea el borrador y lleva a %s", async (path, location) => {
    const api = stubTipsApi();

    const response = (await submitNew(
      { title: "  Recepción básica  " },
      path,
    )) as Response;

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(location);
    expect(api.tipCalls).toMatchObject([
      {
        name: "create_tip",
        args: { p_title: "Recepción básica", p_slug: "recepcion-basica" },
      },
    ]);
  });

  it("deja su entrada en la bitácora", async () => {
    const api = stubTipsApi();

    await submitNew({ title: "Saque flotado" });

    expect(api.auditRows).toEqual([
      {
        actor_id: FAKE_USER_ID,
        action: "tip.create",
        entity: "tip",
        entity_id: FAKE_CREATED_TIP_ID,
        details: {
          before: null,
          after: {
            status: "draft",
            slug: "saque-flotado",
            translations: { es: { title: "Saque flotado" } },
          },
        },
      },
    ]);
  });

  it("acepta un título de 120 caracteres, contando un emoji como uno", async () => {
    const api = stubTipsApi();

    await submitNew({ title: "🏐".repeat(TITLE_LIMIT) });

    expect(api.tipCalls).toHaveLength(1);
  });

  it.each([
    ["vacío", { title: "" }, "", "required"],
    ["de solo espacios", { title: "   " }, "   ", "required"],
    ["que no llega", {}, "", "required"],
    [
      "de 121 caracteres",
      { title: "a".repeat(TITLE_LIMIT + 1) },
      "a".repeat(TITLE_LIMIT + 1),
      "tooLong",
    ],
  ] as const)(
    "un título %s responde 400, conserva lo escrito y no crea nada",
    async (_case, fields, title, error) => {
      const api = stubTipsApi();

      const result = await submitNew(fields);

      expect(readResult(result)).toEqual({
        status: 400,
        body: { status: "invalid", title, error },
      });
      expect(api.tipCalls).toEqual([]);
      expect(api.auditRows).toEqual([]);
    },
  );

  it("si la base falla no escribe en la bitácora", async () => {
    const api = stubTipsApi({ tipsFailureStatus: 500 });

    await expect(submitNew({ title: "Saque" })).rejects.toThrow(/tip/);
    expect(api.auditRows).toEqual([]);
  });
});

describe("tips del panel: editar", () => {
  function edit(tipId: string): ReturnType<typeof loadTip> {
    return loadTip(buildRequestArgs(`/admin/tips/${tipId}`, { tipId }));
  }

  it("entrega el borrador de la dirección", async () => {
    stubTipsApi({ tips: [tipRow({ state: "draft" })] });

    await expect(edit(FIRST_ID)).resolves.toEqual({
      title: "Saque flotado",
      slug: "saque-flotado",
      state: "draft",
    });
  });

  it.each([MISSING_ID, "no-es-un-id"])(
    "un tip que no existe (%s) responde 404",
    async (tipId) => {
      stubTipsApi({ tips: [tipRow()] });

      await expect(edit(tipId)).rejects.toMatchObject({
        init: { status: 404 },
      });
    },
  );
});

describe("tips del panel: permisos", () => {
  const OUTSIDERS = [
    ["un comprador", "buyer", 404],
    ["el staff", "staff", 302],
  ] as const;

  async function readStatus(work: () => Promise<unknown>): Promise<number> {
    try {
      await work();
    } catch (thrown) {
      if (thrown instanceof Response) return thrown.status;
      return (thrown as { init: ResponseInit }).init.status ?? 200;
    }
    throw new Error("Se esperaba que la guardia cortara la petición");
  }

  async function passGuards(cookie?: string): Promise<void> {
    const args = buildRequestArgs<Parameters<typeof requirePanelMember>[0]>(
      "/admin/tips",
      { cookie },
    );
    const next = vi.fn();
    await requirePanelMember(args, next);
    expect(args.context.get(panelMemberContext).role).not.toBe("admin");
    await requireAdmin(args, next);
  }

  it("las pantallas y su envío están bajo la guardia de admin", () => {
    expect(PANEL_ADMIN_PAGES.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["adminTips", "adminTipNew", "adminTip"]),
    );
  });

  it.each(OUTSIDERS)("%s no entra al módulo", async (_case, role, code) => {
    const api = stubTipsApi({ profile: { ...ADMIN_PROFILE, role } });

    expect(await readStatus(() => passGuards())).toBe(code);
    expect(api.tipCalls).toEqual([]);
  });

  it("alguien sin sesión va a la entrada", async () => {
    const api = stubTipsApi();

    expect(await readStatus(() => passGuards(""))).toBe(302);
    expect(api.tipCalls).toEqual([]);
  });

  it.each(OUTSIDERS)("%s no puede crear", async (_case, role, code) => {
    const api = stubTipsApi({ profile: { ...ADMIN_PROFILE, role } });

    expect(await readStatus(() => submitNew({ title: "Saque" }))).toBe(code);
    expect(api.tipCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });

  it("alguien sin sesión no puede crear", async () => {
    const api = stubTipsApi();
    const send = (): ReturnType<typeof createTip> =>
      createTip(
        buildRequestArgs("/admin/tips/nuevo", {
          fields: { title: "Saque" },
          cookie: "",
        }),
      );

    expect(await readStatus(send)).toBe(302);
    expect(api.tipCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });
});
