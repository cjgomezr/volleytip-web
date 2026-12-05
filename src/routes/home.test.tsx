import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SiteStat } from "~/lib/site-stats.server";
import { getMessages } from "~/lib/i18n/messages.server";
import { TranslationsProvider } from "~/lib/i18n/translations-context";

import { SITE_STATS_TIMEOUT_MS } from "~/lib/load-site-stats.server";

import Home, { loader, meta, type HomeData } from "./home";

vi.mock("~/lib/site-stats.server", () => ({ readSiteStats: vi.fn() }));
const { readSiteStats } = await import("~/lib/site-stats.server");
const readSiteStatsMock = vi.mocked(readSiteStats);

vi.mock("~/lib/tips.server", () => ({ readTipsOverview: vi.fn() }));
const { readTipsOverview } = await import("~/lib/tips.server");
const readTipsOverviewMock = vi.mocked(readTipsOverview);

const COUNTS = {
  serve: 3,
  reception: 1,
  setting: 0,
  attack: 2,
  block: 0,
  defense: 5,
} as const;

const HOME_TIPS: NonNullable<HomeData["tips"]> = {
  latest: {
    id: "id-1",
    slug: "saque-flotado",
    title: "Saque flotado",
    titleLanguage: "es",
    thumbnailUrl: "https://miniaturas.prueba.volleytip.test/uno.jpg",
    durationSeconds: 52,
    fundamental: "serve",
    level: "intermediate",
  },
  counts: COUNTS,
};

const LATEST_TIP = {
  id: "id-1",
  slug: "saque-flotado",
  bunnyVideoId: "video-1",
  orientation: "vertical",
  durationSeconds: 52,
  thumbnailUrl: HOME_TIPS.latest.thumbnailUrl,
  fundamental: "serve",
  level: "intermediate",
  tiktokUrl: null,
  promo: null,
  isFeatured: true,
  publishedAt: "2026-11-01T12:00:00+00:00",
  text: {
    title: "Saque flotado",
    achievement: null,
    keys: [],
    commonError: null,
    practice: null,
  },
  textLanguages: {
    title: "es",
    achievement: "es",
    keys: "es",
    commonError: "es",
    practice: "es",
  },
} as const;

type Language = "es" | "en";

const STATS: readonly SiteStat[] = [
  {
    id: "instagram",
    value: "116K",
    valueLanguage: "es",
    label: "seguidores en Instagram",
    labelLanguage: "es",
  },
  {
    id: "tiktok",
    value: "530K",
    valueLanguage: "es",
    label: "seguidores en TikTok",
    labelLanguage: "es",
  },
];

function buildData(overrides: Partial<HomeData> = {}): HomeData {
  return {
    title: "VolleyTip",
    description: "d",
    language: "es",
    stats: STATS,
    cdnHost: "imagenes-de-prueba.b-cdn.net",
    showCampNotify: false,
    tips: null,
    protection: { siteKey: "1x00000000000000000000AA", timestamp: "1.firma" },
    ...overrides,
  };
}

function renderHome(
  language: Language,
  data = buildData({ language }),
): string {
  const path = language === "es" ? "/" : "/en/";
  const Page = createRoutesStub([
    {
      path,
      Component: () => (
        <TranslationsProvider
          language={language}
          messages={getMessages(language)}
        >
          <Home {...({ loaderData: data } as Parameters<typeof Home>[0])} />
        </TranslationsProvider>
      ),
    },
  ]);
  return renderToStaticMarkup(<Page initialEntries={[path]} />);
}

function loadHome(path: string): ReturnType<typeof loader> {
  return loader({
    request: new Request(`http://localhost${path}`),
  } as Parameters<typeof loader>[0]);
}

afterEach(() => {
  readSiteStatsMock.mockReset();
  readTipsOverviewMock.mockReset();
  vi.restoreAllMocks();
});

describe("home: loader", () => {
  it("devuelve las cifras del idioma de la petición", async () => {
    readSiteStatsMock.mockResolvedValue(STATS);

    const data = await loadHome("/en/");

    expect(readSiteStatsMock).toHaveBeenCalledWith("en");
    expect(data.stats).toEqual(STATS);
    expect(data.language).toBe("en");
  });

  it("sigue sin cifras cuando la base falla", async () => {
    readSiteStatsMock.mockRejectedValue(new Error("base caída"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const data = await loadHome("/");

    expect(data.stats).toEqual([]);
  });

  it("sigue sin cifras cuando la base no responde a tiempo", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    readSiteStatsMock.mockReturnValue(new Promise(() => undefined));

    const pending = loadHome("/");
    await vi.advanceTimersByTimeAsync(SITE_STATS_TIMEOUT_MS);
    const data = await pending;
    vi.useRealTimers();

    expect(data.stats).toEqual([]);
  });

  it("da título y descripción en el idioma de la dirección", async () => {
    readSiteStatsMock.mockResolvedValue([]);

    const spanish = await loadHome("/");
    const english = await loadHome("/en/");

    expect(spanish.description).toContain("Tips de voleibol");
    expect(english.description).toContain("Volleyball tips");
    expect(meta({ loaderData: english } as Parameters<typeof meta>[0])).toEqual(
      [
        { title: english.title },
        { name: "description", content: english.description },
      ],
    );
  });
});

describe("home: héroe", () => {
  it("tiene un solo h1 con el título", () => {
    const html = renderHome("es");

    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("Aprende voley en");
  });

  it("lleva a 'Ver los tips' del listado cuando hay tips publicados", () => {
    const spanish = renderHome("es", buildData({ tips: HOME_TIPS }));
    const english = renderHome(
      "en",
      buildData({ language: "en", tips: HOME_TIPS }),
    );

    expect(spanish).toMatch(/<a[^>]+href="\/tips"[^>]*>Ver los tips</);
    expect(spanish).not.toContain("(se abre en otra pestaña)");
    expect(english).toMatch(/<a[^>]+href="\/en\/tips"[^>]*>Watch the tips</);
  });

  it("sin tips publicados lleva el botón principal a TikTok en otra pestaña", () => {
    const html = renderHome("es");

    expect(html).toMatch(
      /<a[^>]+href="https:\/\/www\.tiktok\.com\/@volleytip"[^>]+target="_blank"[^>]+rel="noopener noreferrer"[^>]*>Ver los tips/,
    );
  });

  it("muestra las cuatro redes y no WhatsApp", () => {
    const html = renderHome("en");

    for (const name of ["TikTok", "Instagram", "YouTube", "Facebook"]) {
      expect(html).toContain(`aria-label="${name}"`);
    }
    expect(html).not.toContain("wa.me");
  });

  it("ya no enlaza al estado del servicio", () => {
    expect(renderHome("es")).not.toContain("/healthz");
  });
});

describe("home: último video", () => {
  it("pinta miniatura, título, fundamento, nivel y enlace a la página del tip", () => {
    const html = renderHome("es", buildData({ tips: HOME_TIPS }));

    expect(html).toMatch(/<a[^>]+href="\/tips\/saque-flotado"/);
    expect(html).toContain("Último video");
    expect(html).toMatch(/<h2[^>]*>Saque flotado<\/h2>/);
    expect(html).toContain(">Saque<");
    expect(html).toContain(">Intermedio<");
    expect(html).toMatch(
      /<img[^>]+src="https:\/\/miniaturas[^"]+uno\.jpg"[^>]+alt=""[^>]+width="270"[^>]+height="480"[^>]+loading="lazy"/,
    );
  });

  it("sin tips no se pinta", () => {
    expect(renderHome("es")).not.toContain("Último video");
  });

  it("el loader entrega el que da la lectura (el destacado gana al más reciente)", async () => {
    readSiteStatsMock.mockResolvedValue([]);
    readTipsOverviewMock.mockResolvedValue({
      latest: LATEST_TIP,
      counts: COUNTS,
    });

    const data = await loadHome("/en/");

    expect(readTipsOverviewMock).toHaveBeenCalledExactlyOnceWith("en");
    expect(data.tips).toEqual(HOME_TIPS);
  });

  it("el loader no da tips cuando no hay ninguno publicado", async () => {
    readSiteStatsMock.mockResolvedValue([]);
    readTipsOverviewMock.mockResolvedValue({ latest: null, counts: COUNTS });

    expect((await loadHome("/")).tips).toBeNull();
  });

  it("si la base falla, la home sale sin los bloques de tips", async () => {
    readSiteStatsMock.mockResolvedValue([]);
    readTipsOverviewMock.mockRejectedValue(new Error("base caída"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await loadHome("/")).tips).toBeNull();
  });
});

function linkTo(html: string, href: string): string {
  const escaped = href.replaceAll("/", "\\/").replace("?", "\\?");
  const found = html.match(new RegExp(`<a[^>]+href="${escaped}"[^>]*>.*?</a>`));
  return found?.[0] ?? "";
}

describe("home: fundamentos", () => {
  it("muestra los seis con su conteo, también los que van en cero", () => {
    const html = renderHome("es", buildData({ tips: HOME_TIPS }));

    const expected = [
      ["saque", "Saque", "3 videos"],
      ["recepcion", "Recepción", "1 video<"],
      ["colocacion", "Colocación", "0 videos"],
      ["ataque", "Ataque", "2 videos"],
      ["bloqueo", "Bloqueo", "0 videos"],
      ["defensa", "Defensa", "5 videos"],
    ] as const;
    for (const [value, name, count] of expected) {
      const link = linkTo(html, `/tips?fundamento=${value}`);
      expect(link).toContain(name);
      expect(link).toContain(count);
    }
  });

  it("en /en/ los enlaces usan los nombres de filtro en inglés", () => {
    const html = renderHome(
      "en",
      buildData({ language: "en", tips: HOME_TIPS }),
    );

    for (const value of [
      "serve",
      "reception",
      "setting",
      "attack",
      "block",
      "defense",
    ]) {
      expect(linkTo(html, `/en/tips?skill=${value}`)).not.toBe("");
    }
  });

  it("sin tips no se pinta", () => {
    expect(renderHome("es")).not.toContain("Aprende por fundamento");
  });
});

describe("home: cifras", () => {
  it("pinta cada cifra con su valor y su leyenda", () => {
    const html = renderHome("es");

    expect(html).toContain("116K");
    expect(html).toContain("seguidores en TikTok");
  });

  it("marca con lang la leyenda que cayó al español en la página en inglés", () => {
    const html = renderHome("en");

    expect(html).toMatch(/lang="es"[^>]*>seguidores en Instagram/);
  });

  it("no pinta el bloque cuando no hay cifras", () => {
    const html = renderHome("es", buildData({ stats: [] }));

    expect(html).not.toContain("VolleyTip en cifras");
  });
});

describe("home: nosotros", () => {
  it("muestra titular y texto en el idioma de la página", () => {
    expect(renderHome("es")).toContain("El voley es para todos");
    expect(renderHome("en")).toContain("Volleyball is for everyone");
  });

  it("pinta la foto con alt, ancho, alto y carga perezosa", () => {
    const html = renderHome("es");

    expect(html).toMatch(/<img[^>]+alt="Camilo[^"]+"/);
    expect(html).toMatch(/<img[^>]+width="640"[^>]+height="360"/);
    expect(html).toContain('loading="lazy"');
  });

  it("enlaza al equipo ahora que Nosotros existe en el mapa de páginas", () => {
    expect(renderHome("es")).toContain(`href="/nosotros"`);
    expect(renderHome("es")).toContain("Conoce al equipo");
  });
});

describe("home: avísame", () => {
  it("muestra la invitación cuando no hay camps próximos", () => {
    expect(renderHome("es", buildData({ showCampNotify: true }))).toContain(
      "Avísame del próximo camp",
    );
  });

  it("no la muestra cuando hay camps próximos", () => {
    expect(renderHome("es")).not.toContain("Avísame del próximo camp");
  });

  it("el loader la pide mientras no haya camps y trae la protección", async () => {
    readSiteStatsMock.mockResolvedValue([]);

    const data = await loadHome("/");

    expect(data.showCampNotify).toBe(true);
    expect(data.protection.timestamp).toMatch(/^\d+\./);
  });
});
