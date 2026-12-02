import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  EMAIL_BAND_VARIANTS,
  renderEmailBody,
  type EmailBandVariant,
  type EmailBody,
  type EmailContent,
} from "./email-body";

const SITE_ORIGIN = "https://sitio-de-prueba.volleytip.test";
const BUTTON = {
  label: "Ver mi pedido",
  url: "https://volleytip.com/p?a=1&b=2",
};
const WITHOUT_BUTTON: EmailContent = {
  band: "lime",
  title: "Gracias por tu compra",
  paragraphs: ["Hola, Ana.", "Recibimos tu pago."],
};
const CONTENT: EmailContent = { ...WITHOUT_BUTTON, button: BUTTON };

const NIGHT = "#140a35";
const MIST = "#d9e6e8";
const BAND_COLORS: Readonly<
  Record<EmailBandVariant, { background: string; text: string }>
> = {
  lime: { background: "#cdf980", text: NIGHT },
  red: { background: "#fc0035", text: NIGHT },
  night: { background: NIGHT, text: MIST },
  light: { background: MIST, text: NIGHT },
};

function render(
  content: EmailContent = CONTENT,
  language: "es" | "en" = "es",
): EmailBody {
  return renderEmailBody({ language, content, siteOrigin: SITE_ORIGIN });
}

function positionsIn(source: string, fragments: readonly string[]): number[] {
  return fragments.map((fragment) => {
    const position = source.indexOf(fragment);
    expect(position, `falta "${fragment}"`).toBeGreaterThanOrEqual(0);
    return position;
  });
}

function ascending(positions: readonly number[]): number[] {
  return [...positions].sort((first, second) => first - second);
}

function tagsOf(html: string, tag: string): string[] {
  return html.match(new RegExp(`<${tag}\\b[^>]*>`, "g")) ?? [];
}

describe("plantilla común: esqueleto", () => {
  it("pone logo, franja, contenido, botón y pie, en ese orden", () => {
    const { html } = render();

    const positions = positionsIn(html, [
      "/brand/wordmark.png",
      "<h1",
      "Recibimos tu pago.",
      "Ver mi pedido",
      "+57 314 648 6275",
    ]);

    expect(positions).toEqual(ascending(positions));
  });

  it("pinta el logo sobre brand-night con su dirección absoluta", () => {
    const { html } = render();

    expect(html).toMatch(
      new RegExp(
        `<td[^>]*bgcolor="${NIGHT}"[^>]*>\\s*<img[^>]*src="${SITE_ORIGIN}/brand/wordmark.png"`,
      ),
    );
  });

  it("lleva como máximo un botón, con su dirección escapada", () => {
    const buttonLinks = tagsOf(render().html, "a").filter((tag) =>
      tag.includes("volleytip.com/p?"),
    );

    expect(buttonLinks).toHaveLength(1);
    expect(buttonLinks[0]).toContain(
      'href="https://volleytip.com/p?a=1&amp;b=2"',
    );
  });

  it("enlaza WhatsApp, Instagram y TikTok en el pie", () => {
    const { html } = render();

    expect(html).toContain('href="https://wa.me/573146486275"');
    expect(html).toContain('href="https://www.instagram.com/volleytip/"');
    expect(html).toContain('href="https://www.tiktok.com/@volleytip"');
  });

  it("no parte el número de WhatsApp en dos líneas", () => {
    expect(render().html).toMatch(
      /<a [^>]*white-space:nowrap;[^>]*>\+57 314 648 6275<\/a>/,
    );
  });

  it("sin imágenes el logo se lee por su texto alternativo, visible sobre la noche", () => {
    const [logo] = tagsOf(render().html, "img");

    expect(logo).toContain('alt="volleytip"');
    expect(logo).toContain(`color:${MIST}`);
    expect(logo).toMatch(/width="\d+" height="\d+"/);
  });

  it("no usa ninguna otra imagen: el correo se lee sin ellas", () => {
    expect(tagsOf(render().html, "img")).toHaveLength(1);
  });

  it("usa tablas de presentación y estilos en línea, sin hojas ni clases", () => {
    const { html } = render();

    const tables = tagsOf(html, "table");
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table).toContain('role="presentation"');
    }
    expect(html).not.toMatch(/<style\b|<link\b|<script\b|\sclass=|var\(--/);
  });

  it("solo usa colores que están en design-system.md", () => {
    const designSystem = readFileSync(
      new URL("../../../design-system.md", import.meta.url),
      "utf8",
    ).toLowerCase();

    for (const band of EMAIL_BAND_VARIANTS) {
      const { html } = render({ ...CONTENT, band });
      const colors = html.match(/#[0-9a-f]{3,8}\b/gi) ?? [];

      expect(colors.length).toBeGreaterThan(0);
      expect(html).not.toMatch(/\brgba?\(|\bhsla?\(/);
      for (const color of colors) {
        expect(designSystem).toContain(color.toLowerCase());
      }
    }
  });
});

describe("plantilla común: variantes de franja", () => {
  it("admite las cuatro variantes", () => {
    expect([...EMAIL_BAND_VARIANTS].sort()).toEqual(
      Object.keys(BAND_COLORS).sort(),
    );
  });

  it.each(EMAIL_BAND_VARIANTS)(
    "la franja %s lleva su fondo y su color de texto",
    (band) => {
      const { html } = render({ ...CONTENT, band });
      const { background, text } = BAND_COLORS[band];

      const cell = /<td([^>]*)>\s*<h1([^>]*)>/.exec(html);

      expect(cell?.[1]).toContain(`bgcolor="${background}"`);
      expect(cell?.[1]).toContain(`background-color:${background}`);
      expect(cell?.[2]).toContain(`color:${text}`);
    },
  );
});

describe("plantilla común: texto plano", () => {
  it("lleva el mismo contenido y la dirección del botón escrita", () => {
    const { text } = render();

    const positions = positionsIn(text, [
      "Gracias por tu compra",
      "Hola, Ana.",
      "Recibimos tu pago.",
      "Ver mi pedido: https://volleytip.com/p?a=1&b=2",
      "WhatsApp al +57 314 648 6275",
      "Instagram: https://www.instagram.com/volleytip/",
      "TikTok: https://www.tiktok.com/@volleytip",
    ]);
    expect(positions).toEqual(ascending(positions));
    expect(text).not.toContain("<");
  });

  it("escribe la dirección de WhatsApp", () => {
    expect(render().text).toContain("https://wa.me/573146486275");
  });
});

describe("plantilla común: idioma", () => {
  it.each([
    ["es", "¿Dudas? Responde este correo o escríbenos por WhatsApp al"],
    ["en", "Questions? Reply to this email or message us on WhatsApp at"],
  ] as const)("el pie sale en %s", (language, help) => {
    const { html, text } = render(CONTENT, language);

    expect(html).toContain(`<html lang="${language}">`);
    expect(html).toContain(help);
    expect(text).toContain(help);
    expect(text).toContain("VolleyTip · Colombia");
  });
});

describe("plantilla común: escape", () => {
  const HOSTILE = '<script>alert("x")</script> & chao';
  const ESCAPED =
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; chao";
  const content: EmailContent = {
    band: "red",
    title: HOSTILE,
    paragraphs: [HOSTILE],
    button: { label: HOSTILE, url: 'https://volleytip.com/"><script>' },
  };

  it("escapa en el HTML el título, el contenido y el botón", () => {
    const { html } = render(content);

    expect(html).not.toContain("<script>");
    expect(html).toContain(`>${ESCAPED}</h1>`);
    expect(html).toContain(`>${ESCAPED}</p>`);
    expect(html).toContain(`>${ESCAPED}</a>`);
    expect(html).toContain(
      'href="https://volleytip.com/&quot;&gt;&lt;script&gt;"',
    );
  });

  it("el texto plano lo deja como se escribió", () => {
    expect(render(content).text).toContain(HOSTILE);
  });
});

describe("plantilla común: textos largos y de varias líneas", () => {
  const LONG = "a".repeat(120);

  it("deja partir una palabra sin espacios en la franja y en el contenido", () => {
    const { html } = render({
      band: "lime",
      title: LONG,
      paragraphs: [LONG],
      button: { label: LONG, url: BUTTON.url },
    });

    const wrappingCells = tagsOf(html, "td").filter((tag) =>
      tag.includes("overflow-wrap:anywhere;"),
    );
    expect(wrappingCells).toHaveLength(2);
    expect(html).toContain("table-layout:fixed;");
  });

  it("separa las líneas del título para que las tildes no se monten", () => {
    expect(render().html).toMatch(/<h1 [^>]*line-height:1.15;/);
  });

  it("conserva los saltos de línea de un párrafo en las dos versiones", () => {
    const { html, text } = render({
      ...WITHOUT_BUTTON,
      paragraphs: ["Primera <b>\r\nSegunda\nTercera"],
    });

    expect(html).toContain("Primera &lt;b&gt;<br>Segunda<br>Tercera</p>");
    expect(text).toContain("Segunda\nTercera");
  });
});

describe("plantilla común: dirección del botón", () => {
  it.each([
    "/pedido",
    "volleytip.com",
    "javascript:alert(1)",
    "data:text/html,x",
  ])("rechaza %s", (url) => {
    const attempt = (): EmailBody =>
      render({ ...CONTENT, button: { label: "Ver", url } });

    expect(attempt).toThrow(/botón/);
    // El error se guarda en `email_log`: no repite la dirección.
    expect(attempt).not.toThrow(url);
  });

  it("admite http, que es el de la base local", () => {
    const url = "http://localhost:3740/";

    expect(
      render({ ...CONTENT, button: { label: "Ver", url } }).text,
    ).toContain(url);
  });
});

describe("plantilla común: sin botón", () => {
  it("no deja la tabla ni el espacio del botón", () => {
    const withButton = render().html;
    const withoutButton = render(WITHOUT_BUTTON).html;

    expect(tagsOf(withoutButton, "table")).toHaveLength(
      tagsOf(withButton, "table").length - 1,
    );
    // El contenido termina en el último párrafo.
    expect(withoutButton).toMatch(/Recibimos tu pago\.<\/p>\s*<\/td>/);
  });

  it("el texto plano pasa del contenido al pie", () => {
    expect(render(WITHOUT_BUTTON).text).toContain("Recibimos tu pago.\n\n--\n");
  });
});
