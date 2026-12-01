import { RouterContextProvider } from "react-router";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import {
  connectToLocalDatabase,
  runAs,
  type Database,
  type Session,
} from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import {
  createTestSession,
  toCookieHeader,
  type TestSession,
} from "~/testing/local-session";
import {
  readLocalSupabaseStatus,
  type LocalSupabaseStatus,
} from "~/testing/local-supabase-status";

// Las plantillas de prueba llevan esta marca para borrarlas sin tocar las
// iniciales.
const TEST_MARK = "[prueba-plantillas]";
const LIKE_TEST_MARK = `${TEST_MARK}%`;
const PERMISSION_DENIED = /permission denied|row-level security/;

type Modules = {
  readonly newRoute: typeof import("~/routes/panel/reply-template-new");
  readonly editRoute: typeof import("~/routes/panel/reply-template-edit");
  readonly moveRoute: typeof import("~/routes/panel/reply-template-move");
  readonly activateRoute: typeof import("~/routes/panel/reply-template-activate");
  readonly deactivateRoute: typeof import("~/routes/panel/reply-template-deactivate");
  readonly listRoute: typeof import("~/routes/panel/reply-templates");
  readonly panel: typeof import("~/lib/panel/panel-middleware.server");
  readonly session: typeof import("~/lib/supabase/session-client.server");
};

// El entorno del servidor se lee al cargar sus módulos: se importan después
// de apuntar las variables a la base local.
async function loadModules(status: LocalSupabaseStatus): Promise<Modules> {
  vi.stubEnv("SUPABASE_URL", status.API_URL);
  vi.stubEnv("SUPABASE_ANON_KEY", status.PUBLISHABLE_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", status.SECRET_KEY);
  return {
    newRoute: await import("~/routes/panel/reply-template-new"),
    editRoute: await import("~/routes/panel/reply-template-edit"),
    moveRoute: await import("~/routes/panel/reply-template-move"),
    activateRoute: await import("~/routes/panel/reply-template-activate"),
    deactivateRoute: await import("~/routes/panel/reply-template-deactivate"),
    listRoute: await import("~/routes/panel/reply-templates"),
    panel: await import("~/lib/panel/panel-middleware.server"),
    session: await import("~/lib/supabase/session-client.server"),
  };
}

describeIntegration("plantillas de respuesta: RLS y siembra", () => {
  let database: Database;
  let modules: Modules;
  let admin: TestSession;
  let staff: TestSession;
  let buyer: TestSession;

  function buildArgs<Args>({
    fields,
    templateId,
  }: { fields?: Record<string, string>; templateId?: string } = {}): Args {
    const request = new Request("http://localhost/admin/plantillas", {
      method: fields === undefined ? "GET" : "POST",
      headers: { Cookie: toCookieHeader(admin.cookies) },
      body: fields === undefined ? undefined : new URLSearchParams(fields),
    });
    const context = new RouterContextProvider();
    context.set(
      modules.panel.panelSessionContext,
      modules.session.createSessionSupabaseClient(request),
    );
    return { request, context, params: { templateId } } as unknown as Args;
  }

  function signedIn({ userId }: TestSession): Session {
    return { kind: "signedIn", userId };
  }

  async function create(name: string, locale = "es"): Promise<string> {
    const response = (await modules.newRoute.action(
      buildArgs({
        fields: {
          locale,
          name: `${TEST_MARK} ${name}`,
          subject: "Asunto",
          body: "Hola {nombre}",
        },
      }),
    )) as Response;
    const location = new URL(
      response.headers.get("Location") ?? "",
      "http://localhost",
    );
    return location.searchParams.get("creada") ?? "";
  }

  function move(
    templateId: string,
    direction: "up" | "down",
  ): Promise<unknown> {
    return modules.moveRoute.action(
      buildArgs({ fields: { direction }, templateId }),
    );
  }

  /** Los nombres de las plantillas de esta prueba en un idioma, en el orden
   * del panel. */
  async function readPanelOrder(locale = "es"): Promise<string[]> {
    const { groups } = await modules.listRoute.loader(buildArgs());
    return (
      groups
        .find(({ code }) => code === locale)
        ?.templates.filter(({ name }) => name.startsWith(TEST_MARK))
        .map(({ name }) => name.slice(TEST_MARK.length + 1)) ?? []
    );
  }

  async function readRow(
    id: string,
  ): Promise<Record<string, unknown> | undefined> {
    const [row] = await database`
      select locale, name, subject, body, sort_order, is_active
      from public.reply_templates where id = ${id}`;
    return row;
  }

  beforeAll(async () => {
    const status = readLocalSupabaseStatus();
    modules = await loadModules(status);
    database = connectToLocalDatabase();
    admin = await createTestSession(status, { role: "admin" });
    staff = await createTestSession(status, { role: "staff" });
    buyer = await createTestSession(status, { role: "buyer" });
  });

  afterEach(async () => {
    await database`
      delete from public.reply_templates where name like ${LIKE_TEST_MARK}`;
  });

  // El admin se queda: `audit_log` no deja borrar al autor de una entrada.
  afterAll(async () => {
    vi.unstubAllEnvs();
    await database.end();
  });

  it("trae cuatro plantillas en español y las mismas cuatro en inglés", async () => {
    const rows = await database<
      { locale: string; name: string; is_active: boolean }[]
    >`
      select locale, name, is_active from public.reply_templates
      where name not like ${LIKE_TEST_MARK}
      order by locale desc, sort_order`;

    expect(rows.map(({ locale, name }) => [locale, name])).toEqual([
      ["es", "Información de camps"],
      ["es", "Estado de un pedido"],
      ["es", "Propuesta de marca recibida"],
      ["es", "Gracias por la sugerencia de tip"],
      ["en", "Camp information"],
      ["en", "Order status"],
      ["en", "Brand proposal received"],
      ["en", "Thanks for the tip suggestion"],
    ]);
    expect(rows.every(({ is_active }) => is_active)).toBe(true);
  });

  it("cada plantilla inicial saluda con {nombre}", async () => {
    const rows = await database<{ body: string }[]>`
      select body from public.reply_templates
      where name not like ${LIKE_TEST_MARK}`;

    expect(rows).toHaveLength(8);
    for (const { body } of rows) expect(body).toContain("{nombre}");
  });

  it("tiene RLS activado y comentario de ámbito", async () => {
    const [table] = await database<{ has_rls: boolean; comment: string }[]>`
      select relrowsecurity as has_rls,
             obj_description(oid, 'pg_class') as comment
      from pg_class where oid = 'public.reply_templates'::regclass`;

    expect(table?.has_rls).toBe(true);
    expect(table?.comment).toMatch(/^scope: web\./);
  });

  it("un visitante no la lee ni la escribe", async () => {
    const anonymous: Session = { kind: "anonymous" };

    await expect(
      runAs(
        database,
        anonymous,
        (transaction) => transaction`select id from public.reply_templates`,
      ),
    ).rejects.toThrow(PERMISSION_DENIED);
    await expect(
      runAs(
        database,
        anonymous,
        (transaction) => transaction`
          insert into public.reply_templates (locale, name, subject, body)
          values ('es', ${`${TEST_MARK} x`}, 'x', 'x')`,
      ),
    ).rejects.toThrow(PERMISSION_DENIED);
  });

  it.each(["staff", "buyer"] as const)(
    "un %s no lee ninguna ni puede escribir",
    async (role) => {
      const session = signedIn(role === "staff" ? staff : buyer);
      const id = await create("Una");

      const read = await runAs(
        database,
        session,
        (transaction) => transaction`select id from public.reply_templates`,
      );
      const updated = await runAs(
        database,
        session,
        (transaction) => transaction`
          update public.reply_templates set name = 'otro'
          where id = ${id} returning id`,
      );

      expect(read).toHaveLength(0);
      expect(updated).toHaveLength(0);
      await expect(
        runAs(
          database,
          session,
          (transaction) => transaction`
            insert into public.reply_templates (locale, name, subject, body)
            values ('es', ${`${TEST_MARK} x`}, 'x', 'x')`,
        ),
      ).rejects.toThrow(PERMISSION_DENIED);
      for (const call of [
        (transaction: Parameters<Parameters<typeof runAs>[2]>[0]) =>
          transaction`select public.create_reply_template('es', 'x', 'x', 'x')`,
        (transaction: Parameters<Parameters<typeof runAs>[2]>[0]) =>
          transaction`select public.save_reply_template(${id}, '{}', '{}')`,
        (transaction: Parameters<Parameters<typeof runAs>[2]>[0]) =>
          transaction`select public.set_reply_template_active(${id}, false)`,
        (transaction: Parameters<Parameters<typeof runAs>[2]>[0]) =>
          transaction`select public.move_reply_template(${id}, 'up')`,
      ]) {
        await expect(runAs(database, session, call)).rejects.toThrow(
          /solo un admin/,
        );
      }
    },
  );

  it("un admin lee todas", async () => {
    const rows = await runAs(
      database,
      signedIn(admin),
      (transaction) => transaction`select id from public.reply_templates`,
    );

    expect(rows.length).toBeGreaterThanOrEqual(8);
  });

  it("ni un admin borra una plantilla desde su sesión", async () => {
    const id = await create("Una");

    await expect(
      runAs(
        database,
        signedIn(admin),
        (transaction) =>
          transaction`delete from public.reply_templates where id = ${id}`,
      ),
    ).rejects.toThrow(PERMISSION_DENIED);
    expect(await readRow(id)).toBeDefined();
  });

  it("ni un admin le cambia el idioma", async () => {
    const id = await create("Una");

    await expect(
      runAs(
        database,
        signedIn(admin),
        (transaction) => transaction`
          update public.reply_templates set locale = 'en' where id = ${id}`,
      ),
    ).rejects.toThrow(PERMISSION_DENIED);
    expect((await readRow(id))?.locale).toBe("es");
  });

  it.each([
    ["name", "a".repeat(81)],
    ["subject", "a".repeat(151)],
    ["body", "a".repeat(5001)],
    ["name", "  "],
    ["subject", ""],
    ["body", " \n "],
  ])("la base rechaza un valor inválido en %s", async (column, value) => {
    const id = await create("Una");

    await expect(
      database`
        update public.reply_templates
        set ${database({ [column]: value })} where id = ${id}`,
    ).rejects.toThrow(`reply_templates_${column}_check`);
  });

  it("nace activa y al final del orden de su idioma", async () => {
    const [last] = await database<{ es: number; en: number }[]>`
      select max(sort_order) filter (where locale = 'es') as es,
             max(sort_order) filter (where locale = 'en') as en
      from public.reply_templates`;

    const spanish = await create("Una");
    const english = await create("Two", "en");

    expect(await readRow(spanish)).toMatchObject({
      is_active: true,
      sort_order: (last?.es ?? 0) + 1,
    });
    expect(await readRow(english)).toMatchObject({
      locale: "en",
      sort_order: (last?.en ?? 0) + 1,
    });
  });

  it("edita los textos y deja el idioma como estaba", async () => {
    const id = await create("Una");

    await modules.editRoute.action(
      buildArgs({
        templateId: id,
        fields: {
          "base:name": `${TEST_MARK} Una`,
          "base:subject": "Asunto",
          "base:body": "Hola {nombre}",
          locale: "en",
          name: `${TEST_MARK} Otra`,
          subject: "<b>Asunto</b>",
          body: "Línea una\r\nLínea dos",
        },
      }),
    );

    expect(await readRow(id)).toMatchObject({
      locale: "es",
      name: `${TEST_MARK} Otra`,
      subject: "<b>Asunto</b>",
      body: "Línea una\nLínea dos",
    });
  });

  it("la base no escribe sobre un campo que ya no es el que se vio", async () => {
    const id = await create("Una");
    const save = (changes: object, expected: object): Promise<unknown> =>
      runAs(
        database,
        signedIn(admin),
        (transaction) => transaction`
          select public.save_reply_template(
            ${id},
            ${transaction.json(changes as never)},
            ${transaction.json(expected as never)}
          )`,
      );

    await save({ body: "Primero" }, { body: "Hola {nombre}" });

    await expect(
      save({ body: "Segundo" }, { body: "Hola {nombre}" }),
    ).rejects.toThrow("reply_templates_stale_check");
    await expect(save({ body: "Sin ver" }, {})).rejects.toThrow(
      "reply_templates_stale_check",
    );
    await save({ subject: "Otro" }, { subject: "Asunto" });
    expect(await readRow(id)).toMatchObject({
      body: "Primero",
      subject: "Otro",
    });
  });

  it("dos guardados a la vez del mismo campo: uno gana y el otro se entera", async () => {
    const id = await create("Una");
    const submit = (body: string): Promise<unknown> => {
      const painted = {
        "base:name": `${TEST_MARK} Una`,
        "base:subject": "Asunto",
        "base:body": "Hola {nombre}",
      };
      return modules.editRoute.action(
        buildArgs({
          templateId: id,
          fields: {
            ...painted,
            name: `${TEST_MARK} Una`,
            subject: "Asunto",
            body,
          },
        }),
      );
    };

    const results = await Promise.all([submit("De A"), submit("De B")]);

    const stale = results.filter((result) =>
      JSON.stringify(result).includes("stale"),
    );
    expect(stale).toHaveLength(1);
  });

  it("sube y baja solo dentro de su idioma", async () => {
    await create("Uno");
    const second = await create("Dos");
    await create("One", "en");
    await create("Three");

    await move(second, "up");
    const afterUp = await readPanelOrder();
    await move(second, "down");

    expect(afterUp).toEqual(["Dos", "Uno", "Three"]);
    expect(await readPanelOrder()).toEqual(["Uno", "Dos", "Three"]);
    expect(await readPanelOrder("en")).toEqual(["One"]);
  });

  it("en el extremo de su idioma no se mueve", async () => {
    const last = await create("Última");

    const result = await move(last, "down");

    expect(result).toMatchObject({ status: "unchanged" });
  });

  it("dos movimientos a la vez no dejan dos plantillas en el mismo lugar", async () => {
    await create("Uno");
    const second = await create("Dos");
    const third = await create("Tres");

    await Promise.all([move(second, "up"), move(third, "up")]);

    const rows = await database<{ sort_order: number }[]>`
      select sort_order from public.reply_templates where locale = 'es'`;
    expect(new Set(rows.map(({ sort_order }) => sort_order)).size).toBe(
      rows.length,
    );
  });

  it("desactiva y vuelve a activar, y la fila sigue ahí", async () => {
    const id = await create("Una");

    await modules.deactivateRoute.action(
      buildArgs({ fields: {}, templateId: id }),
    );
    const inactive = await readRow(id);
    await modules.activateRoute.action(
      buildArgs({ fields: {}, templateId: id }),
    );

    expect(inactive?.is_active).toBe(false);
    expect((await readRow(id))?.is_active).toBe(true);
  });

  it("cada acción deja su entrada en la bitácora", async () => {
    await create("Una");
    const id = await create("Dos");
    await modules.editRoute.action(
      buildArgs({
        templateId: id,
        fields: {
          "base:name": `${TEST_MARK} Dos`,
          "base:subject": "Asunto",
          "base:body": "Hola {nombre}",
          name: `${TEST_MARK} Tres`,
          subject: "A",
          body: "B",
        },
      }),
    );
    await move(id, "up");
    await modules.deactivateRoute.action(
      buildArgs({ fields: {}, templateId: id }),
    );
    await modules.activateRoute.action(
      buildArgs({ fields: {}, templateId: id }),
    );

    const entries = await database<{ action: string }[]>`
      select action from public.audit_log
      where entity = 'reply_template' and entity_id = ${id}
      order by created_at`;

    expect(entries.map(({ action }) => action)).toEqual([
      "reply_template.create",
      "reply_template.update",
      "reply_template.reorder",
      "reply_template.deactivate",
      "reply_template.activate",
    ]);
  });
});
