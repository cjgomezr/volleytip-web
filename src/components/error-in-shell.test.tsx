import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import { ErrorInShell } from "./error-in-shell";

const NOT_FOUND = { status: 404, statusText: "", internal: false, data: null };
const FORBIDDEN = { ...NOT_FOUND, status: 403 };

function render(language: "es" | "en", error: unknown = NOT_FOUND): string {
  const path = language === "es" ? "/nada" : "/en/nada";
  const Page = createRoutesStub([
    {
      path,
      Component: () => (
        <TranslationsProvider
          language={language}
          messages={getMessages(language)}
        >
          <ErrorInShell error={error} year={2026} />
        </TranslationsProvider>
      ),
    },
  ]);
  return renderToStaticMarkup(<Page initialEntries={[path]} />);
}

function searchForm(html: string): string {
  return html.match(/<form[^>]+role="search".*?<\/form>/)?.[0] ?? "";
}

describe("404: buscador", () => {
  it.each([
    ["es", "/tips", "buscar"],
    ["en", "/en/tips", "search"],
  ] as const)(
    "AC-028: en %s el formulario apunta al listado de su idioma",
    (language, action, name) => {
      const form = searchForm(render(language));

      expect(form).toContain(`action="${action}"`);
      expect(form).toContain('method="get"');
      expect(form).toMatch(new RegExp(`<input[^>]+name="${name}"`));
    },
  );

  // Vacío, el listado ignora el parámetro (`tips-query.test.ts`): basta con
  // que el campo no exija nada ni mande filtros.
  it("se puede enviar vacío y no manda nada más que la búsqueda", () => {
    const form = searchForm(render("es"));

    expect(form).not.toContain("required");
    expect(form).not.toContain('type="hidden"');
    expect(form.match(/<input/g)).toHaveLength(1);
  });

  it("solo sale en el 404", () => {
    expect(searchForm(render("es", FORBIDDEN))).toBe("");
  });
});
