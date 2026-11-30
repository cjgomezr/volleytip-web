import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import type { TipEditorView, TipVideoView } from "~/lib/admin/tip-editor";
import {
  buildSampleEditor,
  type SampleEditorState,
} from "~/lib/admin/sample-tip-editor";
import type { Language } from "~/lib/i18n/languages";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import {
  TipEditorScreen,
  type TipEditorScreenProps,
} from "./tip-editor-screen";

// El primer pintado, que es lo que ve quien no tiene JavaScript. Las pestañas
// aparecen al hidratar: las prueba Playwright.

function renderProps(
  props: TipEditorScreenProps,
  language: Language = "es",
): string {
  const Stub = createRoutesStub([
    {
      path: "*",
      Component: () => (
        <TranslationsProvider
          language={language}
          messages={getMessages(language)}
        >
          <TipEditorScreen {...props} />
        </TranslationsProvider>
      ),
    },
  ]);
  const path = `${language === "es" ? "" : "/en"}/admin/tips/${props.tipId}`;
  return renderToStaticMarkup(<Stub initialEntries={[path]} />);
}

function sample(
  state: SampleEditorState,
  changes: Partial<TipEditorView> = {},
): TipEditorScreenProps {
  const { view, outcome } = buildSampleEditor(state, "es");
  return { ...view, ...changes, initialOutcome: outcome };
}

function render(
  state: SampleEditorState,
  changes: Partial<TipEditorView> = {},
): string {
  return renderProps(sample(state, changes));
}

function findField(html: string, name: string): string {
  const [tag = ""] =
    new RegExp(`<(input|select|textarea)\\b[^>]*name="${name}"[^>]*>`).exec(
      html,
    ) ?? [];
  return tag;
}

function buttons(html: string): string[] {
  return [...html.matchAll(/<button\b[^>]*>(.*?)<\/button>/g)].map(
    ([, text = ""]) => text.replace(/<[^>]+>/g, ""),
  );
}

describe("editor de tips: campos", () => {
  it("pinta los campos de cada idioma activo", () => {
    const html = render("publicado");

    for (const code of ["es", "en"]) {
      for (const part of [
        "title",
        "achievement",
        "key1",
        "key2",
        "key3",
        "commonError",
        "practice",
      ]) {
        expect(findField(html, `${part}.${code}`)).not.toBe("");
      }
    }
    expect(html).toContain("Error común (Español)");
    expect(html).toContain("Practícalo (English)");
  });

  it("permite elegir fundamento, nivel, TikTok, promo y fecha", () => {
    const html = render("publicado");

    for (const name of [
      "fundamental",
      "level",
      "tiktokUrl",
      "promo",
      "slug",
      "publishAt",
    ]) {
      expect(findField(html, name)).not.toBe("");
    }
    expect(findField(html, "publishAt")).toContain('type="datetime-local"');
    expect(findField(html, "publishAt")).toContain('value="2026-11-20T10:00"');
    expect(buttons(html)).toContain("Quitar destacado");
    expect(buttons(render("borrador"))).toContain("Destacar este tip");
  });

  it.each<[string, TipVideoView, string]>([
    ["sin video", { kind: "none" }, "Sin video"],
    ["borrado", { kind: "gone" }, "este video ya no existe"],
    [
      "sin confirmar",
      {
        kind: "unavailable",
        details: {
          durationSeconds: 47,
          orientation: "vertical",
          thumbnailUrl: null,
        },
      },
      "Bunny no respondió",
    ],
  ])("dice el estado de un video %s", (_case, video, text) => {
    expect(render("borrador", { video })).toContain(text);
  });

  it.each([
    ["ready", "Listo"],
    ["processing", "Procesando"],
    ["failed", "Falló"],
  ] as const)("dice el estado %s del video en Bunny", (status, name) => {
    const video: TipVideoView = {
      kind: "found",
      status,
      details: {
        durationSeconds: null,
        orientation: null,
        thumbnailUrl: null,
      },
    };

    expect(render("borrador", { video })).toContain(`>${name}<`);
  });

  it("muestra miniatura, duración y orientación", () => {
    const html = render("publicado");

    expect(html).toMatch(/<img[^>]*alt="Miniatura del video"/);
    expect(html).toContain(">0:47<");
    expect(html).toContain(">Vertical<");
  });
});

describe("editor de tips: estados", () => {
  it("un borrador ofrece guardar y publicar", () => {
    const html = render("borrador");

    expect(buttons(html)).toEqual(
      expect.arrayContaining(["Guardar borrador", "Publicar"]),
    );
    expect(buttons(html)).not.toContain("Retirar");
    expect(html).toMatch(
      /<button[^>]*formAction="\/admin\/tips\/[^"]+\/publicar"/i,
    );
  });

  it.each(["publicado", "programado"] as const)(
    "un tip %s se puede retirar",
    (state) => {
      const html = render(state);

      expect(buttons(html)).toContain("Retirar");
      expect(buttons(html)).not.toContain("Publicar");
    },
  );

  it("un retirado se vuelve a publicar", () => {
    const html = render("publicado", { state: "retired" });

    expect(buttons(html)).toContain("Publicar");
    expect(buttons(html)).not.toContain("Retirar");
  });

  it("no ofrece borrar", () => {
    for (const state of ["borrador", "publicado", "programado"] as const) {
      expect(buttons(render(state)).join(" ")).not.toMatch(/borrar|eliminar/i);
    }
  });

  it("de un programado dice que lo está y cuándo sale", () => {
    const html = render("programado");

    expect(html).toContain('data-tip-state="scheduled"');
    expect(html).toContain(">Programado<");
    expect(html).toMatch(/<time dateTime="2099-03-01T15:00:00Z"/);
  });
});

describe("editor de tips: respuestas sin JavaScript", () => {
  function withStatus(status: "untouched" | "retired"): string {
    return renderProps({
      ...sample("publicado"),
      initialOutcome: { status },
    });
  }

  it("un botón que no cambió nada lo dice en la tarjeta de estado", () => {
    const html = withStatus("untouched");

    // Una sola vez y antes del formulario, que empieza con el video.
    expect(html.split("No había cambios").length).toBe(2);
    expect(html.indexOf("No había cambios")).toBeLessThan(
      html.indexOf("data-tip-video"),
    );
  });

  it("dice que el tip se retiró", () => {
    expect(withStatus("retired")).toContain("Tip retirado.");
  });
});

describe("editor de tips: dirección", () => {
  it("antes de publicar se puede editar", () => {
    const field = findField(render("borrador"), "slug");

    expect(field).not.toContain("readOnly");
  });

  it("después queda fija y lo dice", () => {
    const html = render("publicado");

    expect(findField(html, "slug")).toContain("readOnly");
    expect(html).toContain("Quedó fija con la primera publicación");
  });
});

describe("editor de tips: errores", () => {
  const html = render("editor-errores");

  it.each(["title.es", "fundamental", "level", "tiktokUrl"])(
    "marca el campo %s",
    (name) => {
      expect(findField(html, name)).toContain('aria-invalid="true"');
    },
  );

  it("marca el video que falta", () => {
    expect(html).toMatch(/data-tip-video="processing"[^>]*data-invalid="true"/);
    expect(html).toContain("Bunny todavía procesa el video.");
  });

  it("conserva lo escrito", () => {
    expect(findField(html, "tiktokUrl")).toContain(
      'value="https://youtube.com/watch?v=1"',
    );
    expect(findField(html, "achievement.es")).toContain(
      'value="Tu saque cae sin girar"',
    );
  });

  it("un envío incompleto lo dice sin marcar campos", () => {
    const rejected = renderProps({
      ...sample("borrador"),
      initialOutcome: {
        status: "invalid",
        values: {},
        fieldErrors: {},
        formError: "malformed",
      },
    });

    expect(rejected).toContain("El envío llegó incompleto.");
    expect(rejected).not.toContain('aria-invalid="true"');
  });
});
