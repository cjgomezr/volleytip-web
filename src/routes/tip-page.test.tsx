import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { LanguageAlternates } from "~/components/language-alternates";
import { SiteHeader } from "~/components/site-header";
import type { Language } from "~/lib/i18n/languages";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";
import type { TipDetail } from "~/lib/tip-detail.server";
import {
  buildRelatedTip,
  buildTextLanguages,
  buildTipDetail,
  buildTipText,
} from "~/testing/tip-detail-data";

import { TipPage } from "./tip-page";

const SHARE_URL = "https://volleytip.test/tips/recibe-firme";

function renderInSite(element: ReactElement, at: string): string {
  const language: Language = at.startsWith("/en") ? "en" : "es";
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
  return renderToStaticMarkup(<Stub initialEntries={[at]} />);
}

function render(
  overrides: Partial<TipDetail> = {},
  at = "/tips/recibe-firme",
): string {
  const language: Language = at.startsWith("/en") ? "en" : "es";
  return renderInSite(
    <TipPage
      tip={buildTipDetail(overrides)}
      language={language}
      libraryId="100000"
      shareUrl={SHARE_URL}
    />,
    at,
  );
}

function findLinks(html: string): string[] {
  return html.match(/<a [^>]*>(?:(?!<\/a>)[\s\S])*<\/a>/g) ?? [];
}

// El texto visible y el de lector de pantalla de un trozo de HTML.
function textOf(html: string): string {
  return html.replace(/<[^>]+>/g, "");
}

function linkWith(html: string, text: string): string {
  const found = findLinks(html).find((link) => textOf(link).includes(text));
  if (found === undefined) throw new Error(`No hay enlace "${text}".`);
  return found;
}

function hasLinkWith(html: string, text: string): boolean {
  return findLinks(html).some((link) => textOf(link).includes(text));
}

// Un contenedor sin nada dentro dejaría un hueco en la página.
// La región de estado del aviso de compartir nace vacía a propósito: un lector
// de pantalla solo anuncia cambios en regiones que ya conocía.
const EMPTY_ELEMENT =
  /<(div|p|ol|ul|section|h2)\b(?![^>]*role="status")[^>]*><\/\1>/;

describe("tip: lectura", () => {
  it("muestra fundamento, nivel, duración, título, frase, claves, error común y práctica", () => {
    const text = textOf(render());

    for (const expected of [
      "Recepción",
      "Básico",
      "0:52",
      "Recibe con los brazos firmes",
      "El balón sale alto y cerca de la red",
      "3 claves",
      "Pies quietos",
      "Brazos rectos",
      "Mira el balón",
      "Error común",
      "Doblar los codos al contacto",
      "Practícalo",
      "Diez recepciones contra la pared",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("el título es el único encabezado principal", () => {
    const html = render();

    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Recibe con los brazos firmes<\/h1>/);
  });

  it("las migajas llevan al listado y al listado filtrado por el fundamento", () => {
    const html = render();
    const crumbs = /<nav[^>]*aria-label="Ruta"[\s\S]*?<\/nav>/.exec(html)?.[0];

    expect(linkWith(crumbs ?? "", "Tips")).toContain('href="/tips"');
    expect(linkWith(crumbs ?? "", "Recepción")).toContain(
      'href="/tips?fundamento=recepcion"',
    );
    expect(crumbs).toMatch(
      /aria-current="page"[^>]*>Recibe con los brazos firmes</,
    );
  });

  it("en inglés las migajas usan el filtro en inglés", () => {
    const html = render({}, "/en/tips/recibe-firme");

    expect(linkWith(html, "Reception")).toContain(
      'href="/en/tips?skill=reception"',
    );
  });
});

describe("tip: reproductor", () => {
  it.each([
    ["vertical", "aspect-[9/16]", 'width="1080" height="1920"'],
    ["horizontal", "aspect-video", 'width="1920" height="1080"'],
  ] as const)(
    "un tip %s reserva su espacio con %s",
    (orientation, aspect, size) => {
      const html = render({ orientation });

      expect(html).toContain(aspect);
      expect(html).toContain(size);
    },
  );

  it("el primer pintado trae la miniatura con prioridad, sin el iframe de Bunny", () => {
    const html = render();

    expect(html).not.toContain("<iframe");
    expect(html).toMatch(
      /<img(?=[^>]*src="https:\/\/miniaturas\.prueba\.volleytip\.test\/uno\.jpg")(?=[^>]*fetchPriority="high")(?=[^>]*loading="eager")[^>]*>/i,
    );
  });

  it("antes de hidratar, reproducir es un enlace a la página del video", () => {
    const html = render();

    expect(html).toMatch(
      /<a(?=[^>]*href="https:[^"]*mediadelivery[^"]*embed[^"]*100000[^"]*video-1")(?=[^>]*aria-label="Reproducir video")/,
    );
  });
});

describe("tip: anterior y siguiente", () => {
  it("AC-025: enlaza al anterior y al siguiente y dice 'Tip 3 de 8'", () => {
    const html = render();

    expect(textOf(html)).toContain("Tip 3 de 8");
    expect(linkWith(html, "Anterior")).toContain('href="/tips/tip-2"');
    expect(linkWith(html, "Siguiente")).toContain('href="/tips/tip-4"');
  });

  it("en inglés dice 'Tip 3 of 8' y enlaza en inglés", () => {
    const html = render({}, "/en/tips/recibe-firme");

    expect(textOf(html)).toContain("Tip 3 of 8");
    expect(linkWith(html, "Next")).toContain('href="/en/tips/tip-4"');
  });

  it("AC-025: en el primero no hay 'Anterior'", () => {
    const html = render({ previousSlug: null, position: 1 });

    // La barra de celular sí lo muestra, deshabilitado; aquí solo cuentan los
    // enlaces.
    expect(hasLinkWith(html, "Anterior")).toBe(false);
    expect(hasLinkWith(html, "Siguiente")).toBe(true);
  });

  it("AC-025: en el último no hay 'Siguiente'", () => {
    const html = render({ nextSlug: null, position: 8 });

    expect(hasLinkWith(html, "Siguiente")).toBe(false);
    expect(hasLinkWith(html, "Anterior")).toBe(true);
  });
});

describe("tip: sigue con", () => {
  it("muestra los relacionados con su enlace y el del listado filtrado", () => {
    const html = render();

    expect(textOf(html)).toContain("Sigue con recepción");
    for (const position of [4, 5, 6, 7, 8]) {
      expect(linkWith(html, `Relacionado ${position}`)).toContain(
        `href="/tips/tip-${position}"`,
      );
    }
    expect(linkWith(html, "Ver los 8 tips de recepción")).toContain(
      'href="/tips?fundamento=recepcion"',
    );
  });

  it("con un solo compañero muestra ese", () => {
    const html = render({ related: [buildRelatedTip(1)], total: 2 });

    expect(textOf(html)).toContain("Sigue con recepción");
    expect(hasLinkWith(html, "Relacionado 1")).toBe(true);
  });

  it("sin compañeros no pinta el bloque", () => {
    const html = render({
      related: [],
      total: 1,
      position: 1,
      previousSlug: null,
      nextSlug: null,
    });

    expect(textOf(html)).not.toContain("Sigue con");
    expect(html).not.toMatch(EMPTY_ELEMENT);
  });
});

describe("tip: bloques opcionales", () => {
  it.each([
    ["frase de logro", { achievement: null }, "El balón sale alto"],
    ["claves", { keys: [] }, "clave"],
    ["Error común", { commonError: null }, "Error común"],
    ["Practícalo", { practice: null }, "Practícalo"],
  ] as const)("sin %s no queda ni el hueco", (_what, text, absent) => {
    const html = render({ text: buildTipText(text) });

    expect(textOf(html)).not.toContain(absent);
    expect(html).not.toMatch(EMPTY_ELEMENT);
  });

  it("sin ningún texto opcional deja solo el título", () => {
    const html = render({
      text: buildTipText({
        achievement: null,
        keys: [],
        commonError: null,
        practice: null,
      }),
    });

    expect(textOf(html)).toContain("Recibe con los brazos firmes");
    expect(html).not.toMatch(EMPTY_ELEMENT);
    expect(textOf(html)).not.toContain("clave");
    expect(html).not.toContain("data-tip-notes");
  });

  it("con una sola clave el encabezado va en singular", () => {
    const html = render({ text: buildTipText({ keys: ["Pies quietos"] }) });

    expect(textOf(html)).toContain("1 clave");
    expect(textOf(html)).not.toContain("1 claves");
  });
});

describe("tip: promoción", () => {
  it("con la app configurada lleva a la página de la app", () => {
    const html = render({ promo: "app" });

    expect(linkWith(html, "Conoce la app")).toContain('href="/app"');
    expect(html).not.toContain("https://www.tiktok.com/@volleytip");
  });

  it("con las redes configuradas muestra las redes", () => {
    const html = render({ promo: "social" });

    expect(html).toContain('href="https://www.tiktok.com/@volleytip"');
    expect(html).toContain('href="https://www.instagram.com/volleytip/"');
    expect(textOf(html)).not.toContain("Conoce la app");
  });
});

describe("tip: idioma", () => {
  it("en inglés con textos en inglés no marca ningún idioma", () => {
    const html = render(
      {
        text: buildTipText({ title: "Receive with firm arms" }),
        textLanguages: buildTextLanguages("en"),
        related: [],
      },
      "/en/tips/recibe-firme",
    );

    expect(textOf(html)).toContain("Receive with firm arms");
    expect(textOf(html)).toContain("Common mistake");
    expect(html).not.toContain('lang="es"');
  });

  it("en inglés sin textos en inglés muestra el español y lo marca", () => {
    const html = render(
      { textLanguages: buildTextLanguages("es") },
      "/en/tips/recibe-firme",
    );

    for (const spanish of [
      "Recibe con los brazos firmes",
      "El balón sale alto y cerca de la red",
      "Pies quietos",
      "Doblar los codos al contacto",
      "Diez recepciones contra la pared",
      "Relacionado 4",
    ]) {
      expect(html).toMatch(
        new RegExp(`lang="es"[^>]*>(?:<[^>]+>)*[^<]*${spanish}`),
      );
    }
  });

  it("en español no marca ningún idioma", () => {
    expect(render()).not.toContain('lang="es"');
  });
});

describe("tip: meta y menú", () => {
  it.each([["/tips/recibe-firme"], ["/en/tips/recibe-firme"]])(
    "en %s declara canónica y hreflang del mismo tip",
    (at) => {
      const html = renderInSite(
        <LanguageAlternates siteOrigin="https://volleytip.com" />,
        at,
      );

      expect(html).toContain(
        `<link rel="canonical" href="https://volleytip.com${at}"/>`,
      );
      expect(html).toContain(
        'hrefLang="es" href="https://volleytip.com/tips/recibe-firme"',
      );
      expect(html).toContain(
        'hrefLang="en" href="https://volleytip.com/en/tips/recibe-firme"',
      );
    },
  );

  it.each([
    ["/tips/recibe-firme", "/tips"],
    ["/en/tips/recibe-firme", "/en/tips"],
  ])("en %s el menú marca la sección Tips", (at, listing) => {
    const html = renderInSite(<SiteHeader />, at);

    const current = new RegExp(
      `<a[^>]*aria-current="true"[^>]*href="${listing}"[^>]*>Tips</a>`,
      "g",
    );
    // El menú en línea y el de celular.
    expect(html.match(current)).toHaveLength(2);
  });
});

function barOf(html: string): string {
  const bar = /<nav[^>]*data-tip-bar[\s\S]*?<\/nav>/.exec(html)?.[0];
  if (bar === undefined) throw new Error("No hay barra fija.");
  return bar;
}

describe("compartir tip", () => {
  it("pinta 'Ver en TikTok' con el enlace, en otra pestaña y con rel seguro", () => {
    const html = render({
      tiktokUrl: "https://www.tiktok.com/@volleytip/video/1",
    });
    const link = linkWith(html, "Ver en TikTok");

    expect(link).toContain('href="https://www.tiktok.com/@volleytip/video/1"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
  });

  it("sin enlace de TikTok no pinta el botón", () => {
    expect(textOf(render({ tiktokUrl: null }))).not.toContain("Ver en TikTok");
  });

  it("el primer pintado trae el campo con la dirección, para quien no tiene JavaScript", () => {
    const html = render();

    expect(html).toMatch(/<noscript>[\s\S]*<input[^>]*readOnly=""/);
    expect(html).toContain(`value="${SHARE_URL}"`);
  });

  it("tiene el botón 'Compartir tip' y una región de estado ya presente", () => {
    const html = render();

    expect(html).toContain("Compartir tip");
    expect(html).toMatch(/<p[^>]*role="status"/);
  });
});

describe("compartir tip: dirección", () => {
  it("la dirección del campo es la que recibe la página", () => {
    const enUrl = "https://volleytip.test/en/tips/recibe-firme";
    const html = renderInSite(
      <TipPage
        tip={buildTipDetail()}
        language="en"
        libraryId="100000"
        shareUrl={enUrl}
      />,
      "/en/tips/recibe-firme",
    );

    expect(html).toContain(`value="${enUrl}"`);
  });
});

describe("tip en celular: barra", () => {
  it("Anterior y Siguiente apuntan a los tips correctos", () => {
    const bar = barOf(render());

    expect(linkWith(bar, "Anterior")).toContain('href="/tips/tip-2"');
    expect(linkWith(bar, "Siguiente")).toContain('href="/tips/tip-4"');
    expect(bar).toContain("Compartir tip");
  });

  it("solo se ve en celular", () => {
    expect(barOf(render())).toContain("md:hidden");
  });

  it("en el primer tip Anterior queda deshabilitado y visible (AC-025)", () => {
    const bar = barOf(render({ previousSlug: null, position: 1 }));

    expect(hasLinkWith(bar, "Anterior")).toBe(false);
    expect(bar).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Anterior/);
    expect(hasLinkWith(bar, "Siguiente")).toBe(true);
  });

  it("en el último tip Siguiente queda deshabilitado y visible (AC-025)", () => {
    const bar = barOf(render({ nextSlug: null, position: 8 }));

    expect(hasLinkWith(bar, "Siguiente")).toBe(false);
    expect(bar).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Siguiente/);
  });

  it("las zonas de toque miden 44 px o más", () => {
    const bar = barOf(render());

    expect(bar).toContain("min-h-11");
  });
});

describe("tip en celular: plegables y carrusel", () => {
  it("'Error común' y 'Practícalo' son details nativos", () => {
    const html = render();

    expect(html.match(/<details/g)).toHaveLength(2);
    expect(html).toMatch(/<summary[^>]*>[\s\S]*?Error común/);
    expect(html).toMatch(/<summary[^>]*>[\s\S]*?Practícalo/);
  });

  it("los relacionados van en una lista con desplazamiento horizontal", () => {
    const html = render();

    expect(html).toMatch(/<ul[^>]*snap-x[^>]*>/);
  });
});
