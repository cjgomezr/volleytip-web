import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import {
  buildSampleReplyTemplates,
  type SampleReplyTemplateState,
} from "~/lib/admin/sample-reply-templates";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import { ReplyTemplateEditorScreen } from "./reply-template-editor-screen";
import { ReplyTemplateListScreen } from "./reply-template-list-screen";

// El primer pintado, que es lo que ve quien no tiene JavaScript. El foco y los
// envíos se prueban en `tests/admin-reply-templates-writes.spec.ts`.

function renderElement(element: ReactElement): string {
  const Stub = createRoutesStub([
    {
      path: "*",
      Component: () => (
        <TranslationsProvider language="es" messages={getMessages("es")}>
          {element}
        </TranslationsProvider>
      ),
    },
  ]);
  return renderToStaticMarkup(<Stub initialEntries={["/admin/plantillas"]} />);
}

function render(state: SampleReplyTemplateState): string {
  const sample = buildSampleReplyTemplates(state);
  return renderElement(
    sample.screen === "list" ? (
      <ReplyTemplateListScreen {...sample.view} />
    ) : (
      <ReplyTemplateEditorScreen
        {...sample.view}
        initialOutcome={sample.outcome}
      />
    ),
  );
}

function readRows(html: string): string[] {
  return html.split(/(?=<li data-template-row)/).slice(1);
}

function buttonTag(html: string, label: string): string {
  const tags = [...html.matchAll(/<button[^>]*>/g)].map(([tag]) => tag);
  const found = tags.find((tag) => tag.includes(`aria-label="${label}"`));
  if (found === undefined) throw new Error(`No está el botón "${label}"`);
  return found;
}

function fieldTag(html: string, name: string): string {
  const found = [...html.matchAll(/<(?:input|textarea|select)[^>]*>/g)]
    .map(([tag]) => tag)
    .find((tag) => tag.includes(`name="${name}"`));
  if (found === undefined) throw new Error(`No está el campo "${name}"`);
  return found;
}

const IS_DISABLED = / disabled=""/;
const FIRST_ID = "11111111-1111-4111-8111-111111111111";

describe("plantillas de respuesta: lista en pantalla", () => {
  it("agrupa por idioma, en orden, con nombre y estado", () => {
    const [spanish = "", english = ""] = render("lista")
      .split(/(?=<section)/)
      .slice(1);

    expect(spanish).toMatch(/<h2[^>]*lang="es"[^>]*>Español<\/h2>/);
    expect(english).toMatch(/<h2[^>]*lang="en"[^>]*>English<\/h2>/);
    expect(
      readRows(spanish).map((row) => [
        /<h3[^>]*>([^<]+)<\/h3>/.exec(row)?.[1],
        /data-template-status="(\w+)"/.exec(row)?.[1],
      ]),
    ).toEqual([
      ["Información de camps", "active"],
      ["Estado de un pedido", "active"],
      ["Propuesta de marca recibida para la temporada de torneos", "inactive"],
    ]);
    expect(readRows(english)).toHaveLength(2);
  });

  it.each([
    ["Subir la plantilla 1 (Español)", true],
    ["Bajar la plantilla 1 (Español)", false],
    ["Bajar la plantilla 3 (Español)", true],
    ["Subir la plantilla 1 (English)", true],
    ["Bajar la plantilla 2 (English)", true],
  ])("%s está deshabilitado: %s (extremos por idioma)", (label, expected) => {
    expect(IS_DISABLED.test(buttonTag(render("lista"), label))).toBe(expected);
  });

  it("cada botón es un formulario que funciona sin JavaScript", () => {
    const [first = ""] = readRows(render("lista"));

    expect(first).toContain(`action="/admin/plantillas/${FIRST_ID}/mover"`);
    expect(first).toContain(
      `action="/admin/plantillas/${FIRST_ID}/desactivar"`,
    );
    expect(first).toContain(`href="/admin/plantillas/${FIRST_ID}"`);
  });

  it("ofrece activar la inactiva y no ofrece borrar ninguna", () => {
    const html = render("lista");

    expect(buttonTag(html, "Activar la plantilla 3 (Español)")).toBeDefined();
    expect(html).not.toMatch(/Borrar|Eliminar/);
  });

  it("vacía: lo dice y ofrece crear la primera", () => {
    const html = render("vacia");

    expect(html).toContain("Todavía no hay plantillas.");
    expect(html).toContain('href="/admin/plantillas/nueva"');
    expect(readRows(html)).toEqual([]);
  });

  it("un nombre con HTML se muestra como texto", () => {
    const html = renderElement(
      <ReplyTemplateListScreen
        createdId={null}
        groups={[
          {
            code: "es",
            name: "Español",
            templates: [{ id: FIRST_ID, name: "<b>Camps</b>", isActive: true }],
          },
        ]}
      />,
    );

    expect(html).toContain("&lt;b&gt;Camps&lt;/b&gt;");
    expect(html).not.toContain("<b>Camps</b>");
  });
});

describe("plantillas de respuesta: editor en pantalla", () => {
  it("el nuevo pide nombre, idioma, asunto y cuerpo", () => {
    const html = render("nueva");

    for (const name of ["name", "locale", "subject", "body"]) {
      expect(fieldTag(html, name)).toBeDefined();
    }
  });

  it("al editar, el idioma se muestra y no se puede cambiar", () => {
    const html = render("editor");

    expect(html).toContain("Idioma: Español");
    expect(html).not.toContain('name="locale"');
  });

  it("explica que {nombre} se reemplaza y dice los límites", () => {
    const html = render("nueva");

    expect(html).toContain(
      "{nombre} se reemplaza por el nombre de quien escribió.",
    );
    expect(html).toContain("Máximo 80 caracteres.");
    expect(html).toContain("Máximo 150 caracteres.");
    expect(html).toContain("Máximo 5000 caracteres.");
  });

  it("con errores marca cada campo y conserva lo escrito", () => {
    const html = render("errores");

    for (const name of ["name", "subject", "body"]) {
      expect(fieldTag(html, name)).toContain('aria-invalid="true"');
    }
    expect(fieldTag(html, "name")).toContain(
      'value="Información de camps para clubes',
    );
  });

  it("al editar envía además lo que pintó, para notar un cambio ajeno", () => {
    for (const name of ["base:name", "base:subject", "base:body"]) {
      expect(fieldTag(render("editor"), name)).toContain('type="hidden"');
      expect(render("nueva")).not.toContain(`name="${name}"`);
    }
  });

  it("un campo vacío pide completarlo, sin hablar de un idioma", () => {
    const html = render("errores");

    expect(html).toContain("Completa este campo.");
    expect(html).toContain("Te pasaste del límite de 80 caracteres.");
    expect(html).not.toContain("Escribe el texto en español.");
  });

  it("un choque con otra persona se explica en el formulario", () => {
    const sample = buildSampleReplyTemplates("editor");
    if (sample.screen !== "editor") throw new Error("Se esperaba el editor");
    const html = renderElement(
      <ReplyTemplateEditorScreen
        {...sample.view}
        initialOutcome={{
          status: "invalid",
          formError: "stale",
          fieldErrors: {},
          values: { body: "El mío", "base:body": "El de antes" },
        }}
      />,
    );

    expect(html).toContain("Otra persona cambió este texto");
    expect(html).toContain(">El mío</textarea>");
    expect(html).toContain('name="base:body" value="El de antes"');
  });

  it("el HTML guardado vuelve a los campos como texto", () => {
    const sample = buildSampleReplyTemplates("editor");
    if (sample.screen !== "editor") throw new Error("Se esperaba el editor");
    const html = renderElement(
      <ReplyTemplateEditorScreen
        {...sample.view}
        fields={{
          name: '"><b>',
          subject: "<i>Hola</i>",
          body: "</textarea><script>alert(1)</script>",
        }}
      />,
    );

    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;/textarea&gt;&lt;script&gt;");
    expect(html).toContain('value="&lt;i&gt;Hola&lt;/i&gt;"');
  });
});
