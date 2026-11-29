import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { buildSampleTips, type SampleTipsState } from "~/lib/admin/sample-tips";
import type { Language } from "~/lib/i18n/languages";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import { TipDraftScreen } from "./tip-draft-screen";
import { TipListScreen } from "./tip-list-screen";
import { TipNewScreen } from "./tip-new-screen";

// El primer pintado, que es lo que ve quien no tiene JavaScript.

function buildScreen(state: SampleTipsState, language: Language): ReactElement {
  const sample = buildSampleTips(state, language);
  switch (sample.screen) {
    case "list":
      return <TipListScreen {...sample.view} />;
    case "new":
      return <TipNewScreen initialOutcome={sample.outcome} />;
    case "draft":
      return <TipDraftScreen {...sample.view} />;
  }
}

function render(state: SampleTipsState, language: Language = "es"): string {
  const Stub = createRoutesStub([
    {
      path: "*",
      Component: () => (
        <TranslationsProvider
          language={language}
          messages={getMessages(language)}
        >
          {buildScreen(state, language)}
        </TranslationsProvider>
      ),
    },
  ]);
  const path = language === "es" ? "/admin/tips" : "/en/admin/tips";
  return renderToStaticMarkup(<Stub initialEntries={[path]} />);
}

function readRows(html: string): string[] {
  return html.split(/(?=<li data-tip-row)/).slice(1);
}

function tags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map(
    ([tag]) => tag,
  );
}

const FIRST_ID = "11111111-1111-4111-8111-111111111111";

describe("tips del panel: la pantalla de la lista", () => {
  it("distingue los cuatro estados", () => {
    const rows = readRows(render("lista"));

    expect(rows.map((row) => /data-tip-state="(\w+)"/.exec(row)?.[1])).toEqual([
      "scheduled",
      "draft",
      "published",
      "retired",
    ]);
    for (const [index, name] of [
      "Programado",
      "Borrador",
      "Publicado",
      "Retirado",
    ].entries()) {
      expect(rows[index]).toContain(`>${name}<`);
    }
  });

  it("pinta título, fundamento, nivel y fecha de cada tip", () => {
    const [first] = readRows(render("lista"));

    expect(first).toContain("Recepción con desplazamiento lateral");
    expect(first).toContain("Recepción");
    expect(first).toContain("Intermedio");
    expect(first).toMatch(/Sale el[^<]*<time dateTime="/);
  });

  it("enlaza cada tip a su dirección de edición", () => {
    const [first] = readRows(render("lista"));

    expect(first).toContain(`href="/admin/tips/${FIRST_ID}"`);
  });

  it("pinta la miniatura con medidas, texto alternativo y carga perezosa", () => {
    const images = tags(render("lista"), "img");

    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      for (const attribute of ["width=", "height=", "alt=", 'loading="lazy"']) {
        expect(image).toContain(attribute);
      }
    }
  });

  it("sin miniatura lo dice en su lugar", () => {
    const draft = readRows(render("lista"))[1];

    expect(draft).not.toContain("<img");
    expect(draft).toContain("Sin miniatura");
  });

  it("avisa solo en los que no tienen título en inglés", () => {
    const warned = readRows(render("lista")).map((row) =>
      row.includes("Falta el título en inglés: en /en/ saldrá en español."),
    );

    expect(warned).toEqual([false, true, true, false]);
  });

  it("marca sin clasificar lo que falte de fundamento o de nivel", () => {
    const rows = readRows(render("lista"));

    expect(rows.map((row) => row.split("Sin clasificar").length - 1)).toEqual([
      0, 2, 1, 0,
    ]);
  });

  it("en inglés marca el idioma del título en español", () => {
    const [first] = readRows(render("lista", "en"));

    expect(first).toContain('lang="es"');
    expect(first).toContain("Scheduled");
  });

  it("ofrece un tip nuevo y filtros que van en la dirección", () => {
    const html = render("lista");

    expect(html).toMatch(/<a[^>]*href="\/admin\/tips\/nuevo"[^>]*>Nuevo tip/);
    expect(tags(html, "form")[0]).toContain('method="get"');
    for (const name of ["buscar", "estado", "fundamento"]) {
      expect(html).toContain(`name="${name}"`);
    }
  });
});

describe("tips del panel: vacío", () => {
  it("sin tips lo dice y ofrece crear el primero", () => {
    const html = render("vacia");

    expect(html).toContain("Todavía no hay tips.");
    expect(html).toMatch(
      /<a[^>]*href="\/admin\/tips\/nuevo"[^>]*>Crear el primer tip/,
    );
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Quitar los filtros");
  });

  it("con filtros y sin resultados lo dice y ofrece quitarlos", () => {
    const html = render("sin-resultados");

    expect(html).toContain("Ningún tip coincide con los filtros.");
    expect(html).toMatch(/<a[^>]*href="\/admin\/tips"[^>]*>Quitar los filtros/);
    expect(html).not.toContain("Crear el primer tip");
    expect(html).toContain('value="zzz"');
  });
});

describe("tips del panel: la pantalla de crear", () => {
  it("envía el título a su ruta, aun sin JavaScript", () => {
    const html = render("nuevo");

    expect(tags(html, "form")[0]).toContain('method="post"');
    expect(tags(html, "form")[0]).toContain('action="/admin/tips/nuevo"');
    expect(html).toContain('name="title"');
    expect(html).not.toMatch(/maxlength/i);
  });

  it("con un error marca el campo y conserva lo escrito", () => {
    const html = render("errores");
    const input = tags(html, "input").find((tag) =>
      tag.includes('name="title"'),
    );

    expect(input).toContain('aria-invalid="true"');
    expect(input).toContain('value="Recepción');
    expect(html).toContain("El título admite máximo 120 caracteres.");
  });
});

describe("tips del panel: el borrador recién creado", () => {
  it("muestra su título, su estado y cómo volver a la lista", () => {
    const html = render("borrador");

    expect(html).toContain("Saque flotado");
    expect(html).toContain('data-tip-state="draft"');
    expect(html).toContain('href="/admin/tips"');
  });

  it("en inglés marca el idioma del título", () => {
    const [heading] = tags(render("borrador", "en"), "h1");

    expect(heading).toContain('lang="es"');
    expect(tags(render("borrador"), "h1")[0]).not.toContain("lang=");
  });
});
