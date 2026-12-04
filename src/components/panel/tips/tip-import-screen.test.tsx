import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { buildSampleTips, type SampleTipsState } from "~/lib/admin/sample-tips";
import type { Language } from "~/lib/i18n/languages";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import { TipImportResult } from "./tip-import-result";
import { TipImportScreen } from "./tip-import-screen";
import { TipListScreen } from "./tip-list-screen";

// El primer pintado, que es lo que ve quien no tiene JavaScript.

function buildScreen(state: SampleTipsState, language: Language): ReactElement {
  const sample = buildSampleTips(state, language);
  switch (sample.screen) {
    case "list":
      return <TipListScreen {...sample.view} />;
    case "import":
      return (
        <TipImportScreen view={sample.view} initialOutcome={sample.outcome} />
      );
    default:
      throw new Error(`El estado ${state} no es de estas pruebas`);
  }
}

function renderInRouter(
  element: ReactElement,
  language: Language = "es",
  search = "",
): string {
  const Stub = createRoutesStub([
    {
      path: "*",
      Component: () => (
        <TranslationsProvider
          language={language}
          messages={getMessages(language)}
        >
          {element}
        </TranslationsProvider>
      ),
    },
  ]);
  const path =
    language === "es" ? "/admin/tips/importar" : "/en/admin/tips/import";
  return renderToStaticMarkup(<Stub initialEntries={[`${path}${search}`]} />);
}

function render(state: SampleTipsState, language: Language = "es"): string {
  return renderInRouter(buildScreen(state, language), language);
}

function readCards(html: string): string[] {
  return html.split(/(?=<li data-import-video)/).slice(1);
}

function findTags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map(
    ([tag]) => tag,
  );
}

describe("importar de bunny: la entrada", () => {
  it.each(["lista", "vacia"] as const)(
    'la lista de tips en estado %s ofrece "Importar de Bunny"',
    (state) => {
      expect(render(state)).toMatch(
        /<a[^>]*href="\/admin\/tips\/importar"[^>]*>Importar de Bunny<\/a>/,
      );
      expect(render(state, "en")).toContain('href="/en/admin/tips/import"');
    },
  );
});

describe("importar de bunny: todos y elegidos", () => {
  it("ofrece Importar todos con los videos listos de todas las páginas", () => {
    const html = render("importar");
    const button = findTags(html, "button").find((tag) =>
      tag.includes('name="intent"'),
    );

    expect(button).toContain('value="all"');
    expect(button).toContain('type="submit"');
    expect(html).toContain("Importar todos (98)");
    expect(render("importar", "en")).toContain("Import all (98)");
  });

  it("sin videos pendientes no ofrece Importar todos", () => {
    expect(render("importar-vacio")).not.toContain("Importar todos");
  });

  it("sin ningún video listo no ofrece Importar todos", () => {
    const sample = buildSampleTips("importar", "es");
    if (sample.screen !== "import" || sample.view.status !== "ready") {
      throw new Error("Se esperaba la lista");
    }
    const html = renderInRouter(
      <TipImportScreen
        view={{
          ...sample.view,
          readyCount: 0,
          videos: sample.view.videos.slice(2),
        }}
      />,
    );

    expect(html).not.toContain("Importar todos");
  });

  it("sin elegir nada el botón de elegidos no lleva número", () => {
    expect(render("importar")).toContain(">Importar elegidos<");
  });

  it("Elegir los de esta página necesita JavaScript: sin él no se pinta", () => {
    expect(render("importar")).not.toContain("Elegir los de esta página");
  });
});

describe("importar de bunny: la pantalla", () => {
  it("cada video muestra miniatura, título, duración y orientación", () => {
    const [first = ""] = readCards(render("importar"));

    expect(findTags(first, "img")[0]).toMatch(/width="270"/);
    expect(findTags(first, "img")[0]).toMatch(/height="360"/);
    expect(findTags(first, "img")[0]).toMatch(/loading="lazy"/);
    expect(findTags(first, "img")[0]).toMatch(/alt=""/);
    expect(first).toContain("Recepción con desplazamiento");
    expect(first).toContain("0:47");
    expect(first).toContain("Vertical");
  });

  it("solo los videos listos se pueden elegir, y los demás dicen su estado", () => {
    const cards = readCards(render("importar"));
    const checkboxes = cards.map((card) => findTags(card, "input")[0] ?? "");

    expect(checkboxes.map((tag) => tag.includes(`disabled=""`))).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(checkboxes[0]).toContain('type="checkbox"');
    expect(checkboxes[0]).toContain('name="video"');
    expect(cards[2]).toContain("Procesando");
    expect(cards[2]).toContain("aún no se puede elegir");
    expect(cards[3]).toContain("Falló");
    expect(cards[3]).toContain("no se puede elegir");
  });

  it("un video sin título lo dice", () => {
    expect(readCards(render("importar"))[3]).toContain("Video sin título");
  });

  it("pagina y envía a la misma pantalla", () => {
    const html = render("importar");

    expect(html).toContain('href="/admin/tips/importar?pagina=2"');
    expect(html).toContain("Página 1 de 3");
    expect(findTags(html, "form")[1]).toContain('method="post"');
  });

  it("sin videos pendientes lo dice y no ofrece importar", () => {
    const html = render("importar-vacio");

    expect(html).toContain("No hay videos pendientes por importar.");
    expect(html).not.toContain("Importar elegidos");
  });

  it("con Bunny caído lo dice y deja reintentar", () => {
    const html = render("importar-error");

    expect(html).toContain("Bunny no respondió");
    expect(html).toContain("Los tips que ya existen no cambian.");
    expect(html).toContain("Reintentar");
    expect(findTags(html, "form")[0]).toContain('method="get"');
  });

  it("al terminar dice cuántos creó, cuáles estaban y enlaza a los borradores", () => {
    const html = render("importar-hecho");

    expect(html).toContain("Se crearon 3 tips en borrador.");
    expect(html).toContain("Ya estaban importados:");
    expect(html).toContain("<li>Saque flotado</li>");
    expect(html).toContain("1 video no se importó");
    expect(html).toContain('href="/admin/tips?estado=draft"');
  });

  it("si no creó ninguno, no lo pinta como un logro", () => {
    const html = renderInRouter(
      <TipImportResult
        outcome={{
          status: "imported",
          createdCount: 0,
          alreadyImported: ["Saque flotado"],
          unavailableCount: 0,
        }}
      />,
    );

    expect(html).toContain("No se creó ningún tip.");
    expect(html).not.toContain("bg-brand-lime");
    expect(html).not.toContain("✓");
  });

  it("un envío sin elegir nada se rechaza y lo dice", () => {
    const html = render("importar-sin-elegir");

    expect(html).toContain('role="alert"');
    expect(html).toContain("Elige al menos un video.");
    // Sin JavaScript la página se abre arriba: el aviso va antes de la lista.
    expect(html.indexOf("Elige al menos un video.")).toBeLessThan(
      html.indexOf("<li data-import-video"),
    );
    expect(html.split("Elige al menos un video.")).toHaveLength(2);
  });
});

describe("importar de bunny: buscador y filtros", () => {
  it("es un formulario GET con buscador, orientación, estado y orden", () => {
    const html = render("importar");
    const form = findTags(html, "form").find((tag) =>
      tag.includes('role="search"'),
    );

    expect(form).toContain('method="get"');
    expect(form).toContain('action="/admin/tips/importar"');
    expect(html).toContain('name="buscar"');
    expect(html).toContain('name="orientacion"');
    expect(html).toContain('name="estado"');
    expect(html).toContain('name="orden"');
    // Sin campo de página: cambiar un filtro vuelve a la primera.
    expect(html).not.toContain('name="pagina"');
    expect(html).not.toContain("Quitar los filtros");
  });

  it("cada tarjeta muestra su fecha de subida, salvo la que no tiene", () => {
    const cards = readCards(render("importar"));

    expect(cards[0]).toMatch(/<time dateTime="[^"]+"/i);
    expect(cards[3]).not.toContain("<time");
  });

  it("con filtro cuenta coincidencias y pendientes, y envía con el filtro", () => {
    const html = render("importar-filtrado");
    const post = findTags(html, "form").find((tag) =>
      tag.includes('method="post"'),
    );

    expect(html).toContain("Videos que coinciden: 2 de 105");
    expect(html).toContain("Quitar los filtros");
    expect(html).toContain("Importar todos (2)");
    expect(post).toContain(
      'action="/admin/tips/importar?buscar=con&amp;estado=ready"',
    );
  });

  it("sin resultados lo dice y ofrece quitar los filtros", () => {
    const html = render("importar-sin-resultados");

    expect(html).toContain("Ningún video coincide con los filtros.");
    expect(html).not.toContain("No hay videos pendientes por importar.");
    expect(html).toMatch(
      /<a[^>]*href="\/admin\/tips\/importar"[^>]*>Quitar los filtros<\/a>/,
    );
    expect(html).not.toContain("Importar todos");
    expect(render("importar-sin-resultados", "en")).toContain(
      "No videos match the filters.",
    );
  });

  it("con Bunny caído, reintentar conserva los filtros", () => {
    const sample = buildSampleTips("importar-error", "es");
    if (sample.screen !== "import") throw new Error("Se esperaba importar");
    const html = renderInRouter(
      <TipImportScreen view={sample.view} />,
      "es",
      "?buscar=saque&orden=title&pagina=2",
    );

    expect(html).toContain('name="buscar" value="saque"');
    expect(html).toContain('name="orden" value="title"');
    expect(html).toContain('name="pagina" value="2"');
  });
});

describe("importar de bunny: quitar los filtros", () => {
  it.each(["importar-filtrado", "importar-sin-resultados"] as const)(
    "en %s conserva el orden elegido, que no es un filtro",
    (state) => {
      const sample = buildSampleTips(state, "es");
      if (sample.screen !== "import" || sample.view.status !== "ready") {
        throw new Error("Se esperaba la lista");
      }
      const { view } = sample;
      const html = renderInRouter(
        <TipImportScreen
          view={{ ...view, query: { ...view.query, order: "title" } }}
        />,
      );

      expect(html).toContain('href="/admin/tips/importar?orden=title"');
    },
  );
});
