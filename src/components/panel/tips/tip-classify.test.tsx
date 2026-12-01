import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { buildSampleTips, type SampleTipsState } from "~/lib/admin/sample-tips";
import type { Language } from "~/lib/i18n/languages";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import { TipListScreen } from "./tip-list-screen";

// El primer pintado de la lista de borradores, que es lo que ve quien no
// tiene JavaScript.

const FILTERS = "?estado=draft";
const READY_ID = "66666666-6666-4666-8666-666666666666";

function render(state: SampleTipsState, language: Language = "es"): string {
  const sample = buildSampleTips(state, language);
  if (sample.screen !== "list") throw new Error(`${state} no es la lista`);
  const Stub = createRoutesStub([
    {
      path: "*",
      Component: () => (
        <TranslationsProvider
          language={language}
          messages={getMessages(language)}
        >
          <TipListScreen {...sample.view} initialOutcome={sample.outcome} />
        </TranslationsProvider>
      ),
    },
  ]);
  const path = language === "es" ? "/admin/tips" : "/en/admin/tips";
  return renderToStaticMarkup(<Stub initialEntries={[`${path}${FILTERS}`]} />);
}

function readRows(html: string): string[] {
  return html.split(/(?=<li id="tip-)/).slice(1);
}

function findRow(html: string, tipId = READY_ID): string {
  const row = readRows(html).find((item) => item.includes(`"tip-${tipId}"`));
  if (row === undefined) throw new Error(`No está la fila ${tipId}`);
  return row;
}

describe("clasificar desde la lista: la fila", () => {
  it("cada borrador ofrece fundamento, nivel y guardar", () => {
    const rows = readRows(render("borradores"));

    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) {
      expect(row).toMatch(/<select[^>]*name="fundamental"/);
      expect(row).toMatch(/<select[^>]*name="level"/);
      expect(row).toMatch(/<button[^>]*type="submit"[^>]*>Guardar<\/button>/);
    }
  });

  it("envía a la ruta del tip con los filtros, aun sin JavaScript", () => {
    const row = findRow(render("borradores"));

    expect(row).toContain(
      `action="/admin/tips/${READY_ID}/clasificar${FILTERS}#tip-${READY_ID}"`,
    );
    expect(row).toContain('method="post"');
  });

  it("ofrece publicar solo en la fila que tiene todo", () => {
    const rows = readRows(render("borradores"));
    const offering = rows.filter((row) => row.includes(">Publicar</button>"));

    expect(offering).toHaveLength(1);
    expect(offering[0]).toContain(`"tip-${READY_ID}"`);
    expect(offering[0]).toContain(
      `formAction="/admin/tips/${READY_ID}/publicar-desde-lista${FILTERS}#tip-${READY_ID}"`,
    );
    expect(offering[0]).not.toContain("Para publicar falta");
  });

  it.each([
    [
      "es",
      "Para publicar falta: título en español, fundamento, nivel, video listo.",
    ],
    [
      "en",
      "Missing to publish: Spanish title, fundamental, level, a ready video.",
    ],
  ] as const)("dice qué le falta a la fila (%s)", (language, text) => {
    expect(render("borradores", language)).toContain(text);
  });

  it("las listas sin el filtro de borradores no tienen controles", () => {
    expect(render("lista")).not.toContain('name="level"');
  });

  it("la fila guardada lo dice en una región que se anuncia", () => {
    const row = findRow(render("borradores-guardado"));

    expect(row).toMatch(/role="status"[^>]*>(<[^>]+>)*.*Cambios guardados/);
  });

  it("una publicación rechazada lo explica en su fila y conserva lo elegido", () => {
    const row = findRow(render("borradores-rechazo"));

    expect(row).toContain('role="alert"');
    expect(row).toContain("Bunny todavía procesa el video.");
    expect(row).toMatch(/<option value="defense" selected="">/);
  });

  it("al publicar sin JavaScript, la lista lo anuncia arriba", () => {
    const html = render("borradores-publicado");

    expect(html).toMatch(/role="status"[\s\S]*Tip publicado: /);
  });
});
