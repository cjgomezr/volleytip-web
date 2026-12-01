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
import { BOTH_LANGUAGES } from "~/testing/fake-faqs-api";
import {
  stubReplyTemplatesApi,
  type FakeReplyTemplateRow,
} from "~/testing/fake-reply-templates-api";
import {
  ADMIN_PROFILE,
  buildSessionCookie,
  FAKE_USER_ID,
} from "~/testing/fake-supabase";

import { TEST_ENV } from "../../../tests/support/test-env";
import { action as activate } from "./reply-template-activate";
import { action as deactivate } from "./reply-template-deactivate";
import {
  action as updateTemplate,
  loader as loadEditor,
} from "./reply-template-edit";
import { action as moveTemplate } from "./reply-template-move";
import {
  action as createTemplate,
  loader as loadNew,
} from "./reply-template-new";
import * as listRoute from "./reply-templates";

type Fields = Record<string, string>;

const FIRST_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_ID = "22222222-2222-4222-8222-222222222222";
const ENGLISH_ID = "33333333-3333-4333-8333-333333333333";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const NAME_LIMIT = 80;
const SUBJECT_LIMIT = 150;
const BODY_LIMIT = 5000;

function row(
  id: string,
  changes: Partial<FakeReplyTemplateRow> = {},
): FakeReplyTemplateRow {
  return {
    id,
    name: "Información de camps",
    locale: "es",
    subject: "Los camps",
    body: "Hola {nombre},\n\nGracias.",
    is_active: true,
    ...changes,
  };
}

const TEMPLATES: readonly FakeReplyTemplateRow[] = [
  row(ENGLISH_ID, { locale: "en", name: "Camp information" }),
  row(FIRST_ID),
  row(SECOND_ID, { name: "Estado de un pedido", is_active: false }),
];

const NOT_FOUND = { init: { status: 404 } };
const UNKNOWN_TEMPLATE = { status: 400, code: "P0002", message: "no existe" };

function buildRequestArgs<Args>(
  path: string,
  { fields, templateId }: { fields?: Fields; templateId?: string } = {},
): Args {
  const request = new Request(`http://localhost${path}`, {
    method: fields === undefined ? "GET" : "POST",
    headers: { Cookie: buildSessionCookie(TEST_ENV.SUPABASE_URL) },
    body: fields === undefined ? undefined : new URLSearchParams(fields),
  });
  const context = new RouterContextProvider();
  context.set(panelSessionContext, createSessionSupabaseClient(request));
  return { request, context, params: { templateId } } as unknown as Args;
}

function list(path = "/admin/plantillas"): ReturnType<typeof listRoute.loader> {
  return listRoute.loader(buildRequestArgs(path));
}

function edit(templateId: string): ReturnType<typeof loadEditor> {
  return loadEditor(
    buildRequestArgs(`/admin/plantillas/${templateId}`, { templateId }),
  );
}

function fieldsFor(changes: Fields = {}): Fields {
  return {
    name: "Información de camps",
    subject: "Los camps",
    body: "Hola {nombre},\n\nGracias.",
    ...changes,
  };
}

function submitNew(
  changes: Fields = {},
  path = "/admin/plantillas/nueva",
): ReturnType<typeof createTemplate> {
  const fields = { locale: "es", ...fieldsFor(changes) };
  return createTemplate(buildRequestArgs(path, { fields }));
}

/** Lo que el editor mandó pintado: los textos guardados cuando se abrió. */
function paintedFields(changes: Fields = {}): Fields {
  return Object.fromEntries(
    Object.entries(fieldsFor(changes)).map(([name, value]) => [
      `base:${name}`,
      value,
    ]),
  );
}

function submitEdit(
  templateId: string,
  fields: Fields = fieldsFor(),
  painted: Fields = paintedFields(
    templateId === ENGLISH_ID ? { name: "Camp information" } : {},
  ),
): ReturnType<typeof updateTemplate> {
  return updateTemplate(
    buildRequestArgs(`/admin/plantillas/${templateId}`, {
      fields: { ...painted, ...fields },
      templateId,
    }),
  );
}

type StatusArgs = Parameters<typeof activate>[0] &
  Parameters<typeof deactivate>[0];

function submitStatus(
  action: typeof activate | typeof deactivate,
  templateId: string,
): ReturnType<typeof activate> {
  const args = buildRequestArgs<StatusArgs>(
    `/admin/plantillas/${templateId}/activar`,
    { fields: {}, templateId },
  );
  return action(args);
}

function submitMove(
  templateId: string,
  direction: string,
): ReturnType<typeof moveTemplate> {
  return moveTemplate(
    buildRequestArgs(`/admin/plantillas/${templateId}/mover`, {
      fields: { direction },
      templateId,
    }),
  );
}

/** El estado y el cuerpo de lo que responde un `action`. */
function readResult(result: unknown): { status: number; body: unknown } {
  const { data, init } = result as {
    data?: unknown;
    init?: ResponseInit | null;
  };
  return data === undefined
    ? { status: 200, body: result }
    : { status: init?.status ?? 200, body: data };
}

const CREATED = { create_reply_template: { id: MISSING_ID, sort_order: 5 } };

const SAVED_BEFORE = {
  name: "Información de camps",
  subject: "Los camps",
  body: "Hola {nombre},\n\nGracias.",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("plantillas de respuesta: lista", () => {
  it("las agrupa por idioma, el por defecto primero, en el orden de la base", async () => {
    stubReplyTemplatesApi({ templates: TEMPLATES });

    const { groups } = await list();

    expect(groups).toEqual([
      {
        code: "es",
        name: "Español",
        templates: [
          { id: FIRST_ID, name: "Información de camps", isActive: true },
          { id: SECOND_ID, name: "Estado de un pedido", isActive: false },
        ],
      },
      {
        code: "en",
        name: "English",
        templates: [
          { id: ENGLISH_ID, name: "Camp information", isActive: true },
        ],
      },
    ]);
  });

  it("pide a la base todas, en su orden", async () => {
    const api = stubReplyTemplatesApi({ templates: TEMPLATES });

    await list();

    expect(api.templateReads).toHaveLength(1);
    expect(api.templateReads[0]).toContain(
      "order=sort_order.asc%2Ccreated_at.asc%2Cid.asc",
    );
    expect(api.templateReads[0]).not.toContain("is_active=");
  });

  it("conserva el grupo de un idioma desactivado: sus plantillas se editan", async () => {
    stubReplyTemplatesApi({
      templates: TEMPLATES,
      languages: [
        BOTH_LANGUAGES[0],
        { ...BOTH_LANGUAGES[1], is_active: false },
      ],
    });

    const { groups } = await list();

    expect(groups.map(({ code }) => code)).toEqual(["es", "en"]);
  });

  it("vacía: cada idioma sin plantillas", async () => {
    stubReplyTemplatesApi();

    const { groups } = await list();

    expect(groups.flatMap(({ templates }) => templates)).toEqual([]);
  });

  it("avisa de la plantilla recién creada que nombra la dirección", async () => {
    stubReplyTemplatesApi({ templates: TEMPLATES });

    expect((await list(`/admin/plantillas?creada=${FIRST_ID}`)).createdId).toBe(
      FIRST_ID,
    );
    expect(
      (await list(`/admin/plantillas?creada=${MISSING_ID}`)).createdId,
    ).toBeNull();
  });
});

describe("plantillas de respuesta: crear y editar", () => {
  it("el editor nuevo viene vacío y ofrece los idiomas", async () => {
    stubReplyTemplatesApi();

    const view = await loadNew(buildRequestArgs("/admin/plantillas/nueva"));

    expect(view).toEqual({
      templateId: null,
      isActive: null,
      locale: "es",
      languages: [
        { code: "es", name: "Español" },
        { code: "en", name: "English" },
      ],
      fields: { name: "", subject: "", body: "" },
    });
  });

  it("el editor trae la plantilla guardada", async () => {
    stubReplyTemplatesApi({ templates: TEMPLATES });

    const view = await edit(ENGLISH_ID);

    expect(view).toMatchObject({
      templateId: ENGLISH_ID,
      isActive: true,
      locale: "en",
      fields: { name: "Camp information", subject: "Los camps" },
    });
  });

  it("crea con nombre, idioma, asunto y cuerpo limpios y vuelve a la lista", async () => {
    const api = stubReplyTemplatesApi({ rpcResults: CREATED });

    const result = (await submitNew({
      locale: "en",
      name: "  Camp information\t",
      body: "Hi {nombre},\r\n\r\nThanks.  ",
    })) as Response;

    expect(result.status).toBe(303);
    expect(result.headers.get("Location")).toBe(
      `/admin/plantillas?creada=${MISSING_ID}`,
    );
    expect(api.rpcCalls).toEqual([
      {
        name: "create_reply_template",
        body: {
          p_locale: "en",
          p_name: "Camp information",
          p_subject: "Los camps",
          p_body: "Hi {nombre},\n\nThanks.",
        },
        authorization: "Bearer acceso-vigente",
      },
    ]);
  });

  it("creada desde el panel en inglés, vuelve a la lista en inglés", async () => {
    stubReplyTemplatesApi({ rpcResults: CREATED });

    const result = (await submitNew(
      {},
      "/en/admin/reply-templates/new",
    )) as Response;

    expect(result.headers.get("Location")).toBe(
      `/en/admin/reply-templates?creada=${MISSING_ID}`,
    );
  });

  it("guarda nombre, asunto y cuerpo, y no toca el idioma aunque llegue otro", async () => {
    const api = stubReplyTemplatesApi({
      templates: TEMPLATES,
      rpcResults: {
        save_reply_template: { before: SAVED_BEFORE, after: SAVED_BEFORE },
      },
    });

    const result = await submitEdit(
      FIRST_ID,
      fieldsFor({ subject: "Nuevo asunto", locale: "en" }),
    );

    expect(readResult(result).body).toEqual({ status: "saved" });
    expect(api.rpcCalls[0]?.body).toEqual({
      p_id: FIRST_ID,
      p_changes: { subject: "Nuevo asunto" },
      p_expected: { subject: "Los camps" },
    });
  });

  it("sin cambios no escribe ni registra", async () => {
    const api = stubReplyTemplatesApi({ templates: TEMPLATES });

    const result = await submitEdit(
      FIRST_ID,
      fieldsFor({ body: "Hola {nombre},\r\n\r\nGracias." }),
    );

    expect(readResult(result).body).toEqual({ status: "unchanged" });
    expect(api.rpcCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });

  it("guarda el HTML de cualquier campo como texto", async () => {
    const api = stubReplyTemplatesApi({ rpcResults: CREATED });

    await submitNew({
      name: "<b>Camps</b>",
      subject: "<i>Hola</i>",
      body: "<script>alert(1)</script>\r\n&amp;",
    });

    expect(api.rpcCalls[0]?.body).toMatchObject({
      p_name: "<b>Camps</b>",
      p_subject: "<i>Hola</i>",
      p_body: "<script>alert(1)</script>\n&amp;",
    });
  });

  it.each([MISSING_ID, "no-es-un-id"])(
    "un id que no existe (%s) responde 404",
    async (templateId) => {
      const api = stubReplyTemplatesApi({ templates: TEMPLATES });

      await expect(edit(templateId)).rejects.toMatchObject(NOT_FOUND);
      await expect(submitEdit(templateId)).rejects.toMatchObject(NOT_FOUND);
      expect(api.rpcCalls).toEqual([]);
    },
  );

  it("si la plantilla desaparece al guardar responde 404", async () => {
    stubReplyTemplatesApi({
      templates: TEMPLATES,
      rpcFailure: UNKNOWN_TEMPLATE,
    });

    await expect(
      submitEdit(FIRST_ID, fieldsFor({ name: "Otro" })),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("un fallo de la base no se calla", async () => {
    stubReplyTemplatesApi({
      rpcFailure: { status: 500, code: "XX000", message: "se rompió" },
    });

    await expect(submitNew()).rejects.toThrow(/se rompió/);
  });
});

describe("plantillas de respuesta: dos personas a la vez", () => {
  // Otra persona guardó otro cuerpo después de que esta abrió el editor.
  const CHANGED_BODY = "El cuerpo que guardó otra persona";
  const CHANGED: readonly FakeReplyTemplateRow[] = [
    row(FIRST_ID, { body: CHANGED_BODY }),
  ];
  const SAVED = {
    save_reply_template: { before: SAVED_BEFORE, after: SAVED_BEFORE },
  };

  it("guarda solo lo que la persona cambió y no pisa lo ajeno", async () => {
    const api = stubReplyTemplatesApi({
      templates: CHANGED,
      rpcResults: SAVED,
    });

    await submitEdit(FIRST_ID, fieldsFor({ name: "Otro nombre" }));

    expect(api.rpcCalls[0]?.body).toEqual({
      p_id: FIRST_ID,
      p_changes: { name: "Otro nombre" },
      p_expected: { name: "Información de camps" },
    });
  });

  it("guardar sin haber cambiado nada no devuelve lo anterior", async () => {
    const api = stubReplyTemplatesApi({ templates: CHANGED });

    const result = await submitEdit(FIRST_ID, fieldsFor());

    expect(readResult(result).body).toEqual({ status: "unchanged" });
    expect(api.rpcCalls).toEqual([]);
  });

  it("si las dos hicieron el mismo cambio no es un choque", async () => {
    const api = stubReplyTemplatesApi({ templates: CHANGED });

    const result = await submitEdit(
      FIRST_ID,
      fieldsFor({ body: CHANGED_BODY }),
    );

    expect(readResult(result).body).toEqual({ status: "unchanged" });
    expect(api.rpcCalls).toEqual([]);
  });

  it("si las dos cambiaron el mismo campo responde 400 y conserva lo escrito", async () => {
    const api = stubReplyTemplatesApi({ templates: CHANGED });
    const fields = fieldsFor({ body: "El mío" });

    const { status, body } = readResult(await submitEdit(FIRST_ID, fields));

    expect(status).toBe(400);
    expect(body).toMatchObject({
      formError: "stale",
      fieldErrors: {},
      values: fields,
    });
    expect(api.rpcCalls).toEqual([]);
    expect(api.auditRows).toEqual([]);
  });

  it("si la base ve el choque con la fila bloqueada, también responde 400", async () => {
    const api = stubReplyTemplatesApi({
      templates: TEMPLATES,
      rpcFailure: {
        status: 400,
        code: "23514",
        message: "reply_templates_stale_check: la plantilla cambió",
      },
    });

    const { status, body } = readResult(
      await submitEdit(FIRST_ID, fieldsFor({ name: "Otro" })),
    );

    expect(status).toBe(400);
    expect(body).toMatchObject({ formError: "stale" });
    expect(api.auditRows).toEqual([]);
  });

  it.each(["base:name", "base:subject", "base:body"])(
    "editar sin %s no se toma por válido",
    async (missing) => {
      const api = stubReplyTemplatesApi({ templates: TEMPLATES });
      const painted = Object.fromEntries(
        Object.entries(paintedFields()).filter(([name]) => name !== missing),
      );

      const { body } = readResult(
        await submitEdit(FIRST_ID, fieldsFor({ name: "Otro" }), painted),
      );

      expect(body).toMatchObject({ formError: "malformed" });
      expect(api.rpcCalls).toEqual([]);
    },
  );
});

describe("plantillas de respuesta: validación", () => {
  it.each(["name", "subject", "body"])(
    "%s vacío responde 400, marca el campo y conserva lo escrito",
    async (field) => {
      const api = stubReplyTemplatesApi({ templates: TEMPLATES });
      const fields = fieldsFor({ [field]: "  ​ " });

      for (const result of [
        await submitNew(fields),
        await submitEdit(FIRST_ID, fields),
      ]) {
        const { status, body } = readResult(result);
        expect(status).toBe(400);
        expect(body).toMatchObject({
          status: "invalid",
          formError: null,
          fieldErrors: { [field]: "required" },
          values: fields,
        });
      }
      expect(api.rpcCalls).toEqual([]);
    },
  );

  it.each([
    ["name", NAME_LIMIT],
    ["subject", SUBJECT_LIMIT],
    ["body", BODY_LIMIT],
  ])(
    "%s con más de %i caracteres responde 400, marca el campo y conserva lo escrito",
    async (field, limit) => {
      const api = stubReplyTemplatesApi({ templates: TEMPLATES });
      const fields = fieldsFor({ [field]: "a".repeat(limit + 1) });

      const { status, body } = readResult(await submitEdit(FIRST_ID, fields));

      expect(status).toBe(400);
      expect(body).toMatchObject({
        fieldErrors: { [field]: "tooLong" },
        values: fields,
      });
      expect(api.rpcCalls).toEqual([]);
    },
  );

  it("justo en cada límite se guarda, contando un emoji como un carácter", async () => {
    const api = stubReplyTemplatesApi({ rpcResults: CREATED });

    await submitNew({
      name: "🏐".repeat(NAME_LIMIT),
      subject: "a".repeat(SUBJECT_LIMIT),
      body: `${"a".repeat(BODY_LIMIT - 3)}\r\n\r\nb`,
    });

    expect(api.rpcCalls).toHaveLength(1);
  });

  it("marca todos los campos que estén mal a la vez", async () => {
    stubReplyTemplatesApi();

    const { body } = readResult(
      await submitNew({ name: "", subject: "", body: "" }),
    );

    expect(body).toMatchObject({
      fieldErrors: { name: "required", subject: "required", body: "required" },
    });
  });

  it.each(["name", "subject", "body", "locale"])(
    "un envío sin el campo %s no se toma por válido",
    async (missing) => {
      const api = stubReplyTemplatesApi();
      const fields = Object.fromEntries(
        Object.entries({ locale: "es", ...fieldsFor() }).filter(
          ([name]) => name !== missing,
        ),
      );

      const { status, body } = readResult(
        await createTemplate(
          buildRequestArgs("/admin/plantillas/nueva", { fields }),
        ),
      );

      expect(status).toBe(400);
      expect(body).toMatchObject({ formError: "malformed" });
      expect(api.rpcCalls).toEqual([]);
    },
  );

  it("un idioma que no existe se rechaza", async () => {
    const api = stubReplyTemplatesApi();

    const { status, body } = readResult(await submitNew({ locale: "fr" }));

    expect(status).toBe(400);
    expect(body).toMatchObject({ formError: "malformed" });
    expect(api.rpcCalls).toEqual([]);
  });
});

describe("plantillas de respuesta: ordenar", () => {
  it.each([
    ["up", 1],
    ["down", 3],
  ])("pide a la base mover %s", async (direction, position) => {
    const api = stubReplyTemplatesApi({
      rpcResults: { move_reply_template: { from: 2, to: position } },
    });

    const result = await submitMove(SECOND_ID, direction);

    expect(readResult(result).body).toEqual({
      status: "moved",
      templateId: SECOND_ID,
      direction,
      position,
    });
    expect(api.rpcCalls).toEqual([
      expect.objectContaining({
        name: "move_reply_template",
        body: { p_id: SECOND_ID, p_direction: direction },
      }),
    ]);
  });

  it("en un extremo no cambia nada ni registra", async () => {
    const api = stubReplyTemplatesApi();

    const result = await submitMove(FIRST_ID, "up");

    expect(readResult(result).body).toEqual({
      status: "unchanged",
      templateId: FIRST_ID,
    });
    expect(api.auditRows).toEqual([]);
  });

  it("una dirección desconocida responde 400", async () => {
    const api = stubReplyTemplatesApi();

    const { status, body } = readResult(await submitMove(FIRST_ID, "otra"));

    expect(status).toBe(400);
    expect(body).toMatchObject({ status: "invalid", error: "malformed" });
    expect(api.rpcCalls).toEqual([]);
  });

  it("mover un id que no existe responde 404", async () => {
    stubReplyTemplatesApi({ rpcFailure: UNKNOWN_TEMPLATE });

    await expect(submitMove(MISSING_ID, "up")).rejects.toMatchObject(NOT_FOUND);
  });

  it("algo que no es un id responde 404 sin llegar a la base", async () => {
    const api = stubReplyTemplatesApi();

    await expect(submitMove("otra-cosa", "up")).rejects.toMatchObject(
      NOT_FOUND,
    );
    expect(api.rpcCalls).toEqual([]);
  });
});

describe("plantillas de respuesta: estado", () => {
  it.each([
    ["desactivar", deactivate, false, "deactivated"],
    ["activar", activate, true, "activated"],
  ])("%s pide el cambio a la base", async (_name, action, isActive, status) => {
    const api = stubReplyTemplatesApi({
      rpcResults: { set_reply_template_active: true },
    });

    const result = await submitStatus(action, FIRST_ID);

    expect(readResult(result).body).toEqual({ status, templateId: FIRST_ID });
    expect(api.rpcCalls[0]).toMatchObject({
      name: "set_reply_template_active",
      body: { p_id: FIRST_ID, p_is_active: isActive },
    });
  });

  it("si ya estaba así lo dice y no registra", async () => {
    const api = stubReplyTemplatesApi({
      rpcResults: { set_reply_template_active: false },
    });

    const result = await submitStatus(activate, FIRST_ID);

    expect(readResult(result).body).toEqual({
      status: "unchanged",
      templateId: FIRST_ID,
    });
    expect(api.auditRows).toEqual([]);
  });

  it.each([MISSING_ID, "otra-cosa"])(
    "cambiar %s responde 404",
    async (templateId) => {
      stubReplyTemplatesApi({ rpcFailure: UNKNOWN_TEMPLATE });

      await expect(submitStatus(deactivate, templateId)).rejects.toMatchObject(
        NOT_FOUND,
      );
    },
  );

  it("no hay forma de borrar: ninguna página del panel lo hace", () => {
    const templatePages = PANEL_ADMIN_PAGES.filter(({ id }) =>
      id.startsWith("adminReplyTemplate"),
    ).map(({ id }) => id);

    expect(templatePages).toEqual([
      "adminReplyTemplates",
      "adminReplyTemplateNew",
      "adminReplyTemplate",
      "adminReplyTemplateMove",
      "adminReplyTemplateActivate",
      "adminReplyTemplateDeactivate",
    ]);
    expect("action" in listRoute).toBe(false);
  });
});

describe("plantillas de respuesta: bitácora", () => {
  function auditRow(
    action: string,
    entityId: string,
    details: unknown,
  ): object {
    return {
      actor_id: FAKE_USER_ID,
      action,
      entity: "reply_template",
      entity_id: entityId,
      details,
    };
  }

  it("crear registra la plantilla nueva", async () => {
    const api = stubReplyTemplatesApi({ rpcResults: CREATED });

    await submitNew();

    expect(api.auditRows).toEqual([
      auditRow("reply_template.create", MISSING_ID, {
        before: null,
        after: {
          ...SAVED_BEFORE,
          locale: "es",
          sort_order: 5,
          is_active: true,
        },
      }),
    ]);
  });

  it("editar registra solo lo que cambió, según lo que vio la base", async () => {
    const api = stubReplyTemplatesApi({
      templates: TEMPLATES,
      rpcResults: {
        save_reply_template: {
          before: SAVED_BEFORE,
          after: { ...SAVED_BEFORE, subject: "Nuevo" },
        },
      },
    });

    await submitEdit(FIRST_ID, fieldsFor({ subject: "Nuevo" }));

    expect(api.auditRows).toEqual([
      auditRow("reply_template.update", FIRST_ID, {
        before: { subject: "Los camps" },
        after: { subject: "Nuevo" },
      }),
    ]);
  });

  it("ordenar registra la posición anterior y la nueva", async () => {
    const api = stubReplyTemplatesApi({
      rpcResults: { move_reply_template: { from: 2, to: 1 } },
    });

    await submitMove(SECOND_ID, "up");

    expect(api.auditRows).toEqual([
      auditRow("reply_template.reorder", SECOND_ID, {
        before: { position: 2 },
        after: { position: 1 },
      }),
    ]);
  });

  it.each([
    ["reply_template.deactivate", deactivate, true],
    ["reply_template.activate", activate, false],
  ])("%s registra el cambio de estado", async (name, action, wasActive) => {
    const api = stubReplyTemplatesApi({
      rpcResults: { set_reply_template_active: true },
    });

    await submitStatus(action, FIRST_ID);

    expect(api.auditRows).toEqual([
      auditRow(name, FIRST_ID, {
        before: { is_active: wasActive },
        after: { is_active: !wasActive },
      }),
    ]);
  });
});

describe("plantillas de respuesta: permisos", () => {
  const OUTSIDERS = [
    ["un comprador", "buyer", 404],
    ["el staff", "staff", 302],
  ] as const;

  const WRITES: readonly [string, () => Promise<unknown>][] = [
    ["crear", () => submitNew()],
    ["editar", () => submitEdit(FIRST_ID, fieldsFor({ name: "x" }))],
    ["ordenar", () => submitMove(FIRST_ID, "down")],
    ["desactivar", () => submitStatus(deactivate, FIRST_ID)],
    ["activar", () => submitStatus(activate, SECOND_ID)],
  ];

  async function readStatus(work: () => Promise<unknown>): Promise<number> {
    try {
      await work();
    } catch (thrown) {
      if (thrown instanceof Response) return thrown.status;
      return (thrown as { init: ResponseInit }).init.status ?? 200;
    }
    throw new Error("Se esperaba que la guardia cortara la petición");
  }

  it.each(OUTSIDERS)("%s no llega a leer", async (_case, role, code) => {
    const api = stubReplyTemplatesApi({
      templates: TEMPLATES,
      profile: { ...ADMIN_PROFILE, role },
    });
    const args =
      buildRequestArgs<Parameters<typeof requirePanelMember>[0]>(
        "/admin/plantillas",
      );
    const next = vi.fn();

    const status = await readStatus(async () => {
      await requirePanelMember(args, next);
      expect(args.context.get(panelMemberContext).role).toBe(role);
      await requireAdmin(args, next);
    });

    expect(status).toBe(code);
    expect(api.templateReads).toEqual([]);
  });

  describe.each(OUTSIDERS)("%s", (_case, role, code) => {
    it.each(WRITES)("no puede %s", async (_name, write) => {
      const api = stubReplyTemplatesApi({
        templates: TEMPLATES,
        profile: { ...ADMIN_PROFILE, role },
      });

      expect(await readStatus(write)).toBe(code);
      expect(api.rpcCalls).toEqual([]);
      expect(api.auditRows).toEqual([]);
    });
  });
});
