/**
 * La página de un tip (#159) con tips sembrados en la base local: axe y
 * desborde del vertical y del horizontal en los cuatro anchos y los dos
 * idiomas, el reproductor (con Bunny interceptado), el recorrido y el 404.
 * Las capturas están en `ui.spec.ts`, sobre `/dev/tip`.
 *
 * La declara `tips-page.spec.ts`, que siembra sus tips y los cuenta: así sus
 * pruebas no se cruzan con las que esperan la base sin ninguno. El editor del
 * panel también publica tips (`admin-tips-writes.spec.ts`), en un proyecto
 * aparte que corre al final.
 */
import AxeBuilder from "@axe-core/playwright";

import {
  connectToLocalDatabase,
  type Database,
} from "../../src/testing/database";
import {
  createTipRows,
  daysFromNow,
  type SeededTip,
  type TipRows,
  type TipSeed,
} from "../../src/testing/tip-rows";
import { REACH_TIMEOUT_MS } from "../../src/lib/can-reach";
import { waitForSettledPage } from "./page-ready";
import { expect, test, type Page } from "./test";
import { TEST_ENV } from "./test-env";

const APP_URL = process.env.APP_URL ?? "http://localhost:3740";
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const PHONE = VIEWPORTS[0];
// Un celular donde el marco 9:16 no cabe entero.
const SHORT_PHONE = { width: 390, height: 664 };
const LANGUAGES = [
  { language: "es", prefix: "" },
  { language: "en", prefix: "/en" },
] as const;
const PREFIX = "prueba-tip-detalle";
const MIN_TOUCH_TARGET = 44;
const PLAYER_HOST = "player.mediadelivery.net";
// Los cuatro tips del recorrido, del más antiguo al más reciente.
const SERIES = ["primero", "vertical", "horizontal", "ultimo"] as const;

type SeriesName = (typeof SERIES)[number];

const seeded = new Map<SeriesName, SeededTip>();
let database: Database;
let tips: TipRows;

function find(name: SeriesName): SeededTip {
  const tip = seeded.get(name);
  if (tip === undefined) throw new Error(`No se sembró el tip "${name}".`);
  return tip;
}

function completeText(title: string): NonNullable<TipSeed["translations"]> {
  return {
    es: {
      title,
      achievement: "El balón sale alto y cerca de la red",
      keys: ["Pies quietos", "Brazos rectos", "Mira el balón"],
      commonError: "Doblar los codos al contacto",
      practice: "Diez repeticiones contra la pared",
    },
  };
}

const SERIES_SEEDS: Readonly<Record<SeriesName, TipSeed>> = {
  // Sin frase ni claves.
  primero: { translations: { es: { title: "Carrera de ataque" } } },
  vertical: {
    translations: {
      ...completeText("Remate en línea con el brazo extendido"),
      en: {
        title: "Line attack with a fully extended arm",
        achievement: "The ball lands inside the court",
        keys: ["Late jump", "High elbow", "Open hand"],
        commonError: "Hitting the ball behind your head",
        practice: "Ten attacks from zone four",
      },
    },
  },
  // Sin inglés: en `/en/` sale en español.
  horizontal: {
    orientation: "horizontal",
    promo: "app",
    translations: completeText("Remate en diagonal larga"),
  },
  ultimo: {
    translations: { es: { title: "Finta sobre el bloqueo" } },
  },
};

async function seedSeries(): Promise<void> {
  for (const [position, name] of SERIES.entries()) {
    const tip = await tips.insert({
      fundamental: "attack",
      publishedAt: daysFromNow(-(SERIES.length - position)),
      ...SERIES_SEEDS[name],
    });
    seeded.set(name, tip);
  }
}

async function openTip(
  page: Page,
  name: SeriesName,
  prefix = "",
): Promise<void> {
  const response = await page.goto(
    `${APP_URL}${prefix}/tips/${find(name).slug}`,
  );
  expect(response?.status()).toBe(200);
  await waitForSettledPage(page);
}

async function expectAccessibleWithoutOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflow, "hay desborde horizontal").toBe(false);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

/** Las direcciones que la página le pide al reproductor de Bunny. */
function watchPlayerRequests(page: Page): string[] {
  const requested: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).host === PLAYER_HOST) {
      requested.push(request.url());
    }
  });
  return requested;
}

function playerFrame(page: Page): ReturnType<Page["locator"]> {
  return page.locator("main iframe");
}

function playButton(page: Page): ReturnType<Page["locator"]> {
  return page.getByRole("button", { name: "Reproducir video" });
}

function describeAccessibility(): void {
  for (const name of ["vertical", "horizontal"] as const) {
    for (const { language, prefix } of LANGUAGES) {
      for (const viewport of VIEWPORTS) {
        test.describe(`${name} en ${language} @ ${viewport.width}`, () => {
          test.use({ viewport });

          test("se lee sin scroll horizontal y sin violaciones de axe", async ({
            page,
          }) => {
            await openTip(page, name, prefix);

            await expectAccessibleWithoutOverflow(page);
          });
        });
      }
    }
  }

  for (const name of ["primero", "ultimo"] as const) {
    test.describe(`${name} sin claves ni frase @ ${PHONE.width}`, () => {
      test.use({ viewport: PHONE });

      test("se lee sin scroll horizontal y sin violaciones de axe", async ({
        page,
      }) => {
        await openTip(page, name);

        await expectAccessibleWithoutOverflow(page);
      });
    });
  }
}

function describePlayer(): void {
  test("el reproductor de Bunny solo se pide al tocar reproducir", async ({
    page,
  }) => {
    const requested = watchPlayerRequests(page);
    await openTip(page, "vertical");
    await expect(playerFrame(page)).toHaveCount(0);
    expect(requested).toEqual([]);

    await playButton(page).click();

    const frame = playerFrame(page);
    await expect(frame).toHaveAttribute(
      "title",
      "Video: Remate en línea con el brazo extendido",
    );
    await expect(frame).toHaveAttribute(
      "src",
      `https://${PLAYER_HOST}/embed/${TEST_ENV.BUNNY_STREAM_LIBRARY_ID}/${find("vertical").bunnyVideoId}`,
    );
    await expect(frame).toBeFocused();
    await expect(frame).toHaveCSS("opacity", "1");
    await expect(
      page.frameLocator("main iframe").getByText("Reproductor de prueba"),
    ).toBeVisible();
    // El marco y la comprobación de que Bunny responde.
    expect(new Set(requested)).toEqual(
      new Set([await frame.getAttribute("src")]),
    );
    await expectAccessibleWithoutOverflow(page);
  });

  test("se reproduce con el teclado", async ({ page }) => {
    await openTip(page, "vertical");

    await playButton(page).press("Enter");

    await expect(playerFrame(page)).toBeFocused();
  });

  test("mientras el reproductor no responde, queda la miniatura", async ({
    page,
  }) => {
    // Nunca responde, como una red que corta la petición sin avisar.
    await page.route(`https://${PLAYER_HOST}/**`, () => undefined);
    await openTip(page, "vertical");

    await playButton(page).click();

    await expect(playerFrame(page)).toHaveCSS("opacity", "0");
    await expect(page.locator("main article img")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Cargando el video");
  });

  for (const reason of ["blockedbyclient", "connectionrefused"] as const) {
    test(`si la petición falla (${reason}), queda la miniatura y se puede reintentar`, async ({
      page,
    }) => {
      const player = `https://${PLAYER_HOST}/**`;
      await page.route(player, (route) => route.abort(reason));
      await openTip(page, "vertical");

      await playButton(page).click();

      await expect(
        page.getByText("No pudimos cargar el video. Intenta de nuevo."),
      ).toBeVisible();
      await expect(playerFrame(page)).toHaveCount(0);
      await expect(page.locator("main article img")).toBeVisible();
      await expect(playButton(page)).toBeFocused();
      await expectAccessibleWithoutOverflow(page);

      await page.unroute(player);
      await playButton(page).click();

      await expect(playerFrame(page)).toHaveCSS("opacity", "1");
    });
  }

  test.describe("en un celular angosto", () => {
    test.use({ viewport: PHONE });

    test("el aviso de fallo no tapa el botón de un video horizontal", async ({
      page,
    }) => {
      await page.route(`https://${PLAYER_HOST}/**`, (route) =>
        route.abort("blockedbyclient"),
      );
      await openTip(page, "horizontal");

      await playButton(page).click();

      const message = page.getByText(
        "No pudimos cargar el video. Intenta de nuevo.",
      );
      await expect(message).toBeVisible();
      const button = await playButton(page).boundingBox();
      const notice = await message.boundingBox();
      expect(notice?.y).toBeGreaterThanOrEqual(
        (button?.y ?? 0) + (button?.height ?? 0),
      );
      await expectAccessibleWithoutOverflow(page);
    });
  });

  test.describe("en un celular bajo", () => {
    test.use({ viewport: SHORT_PHONE });

    test("el aviso de fallo de un video vertical queda a la vista, bajo el círculo", async ({
      page,
    }) => {
      await page.route(`https://${PLAYER_HOST}/**`, (route) =>
        route.abort("blockedbyclient"),
      );
      await openTip(page, "vertical");

      await playButton(page).click();

      const message = page.getByText(
        "No pudimos cargar el video. Intenta de nuevo.",
      );
      await expect(message).toBeInViewport({ ratio: 1 });
      const circle = await playButton(page).locator("span").boundingBox();
      const notice = await message.boundingBox();
      expect(circle).not.toBeNull();
      expect(notice).not.toBeNull();
      expect(notice?.y).toBeGreaterThanOrEqual(
        (circle?.y ?? 0) + (circle?.height ?? 0),
      );
      await expectAccessibleWithoutOverflow(page);
      // El aviso no recibe el toque: reintentar sigue siendo todo el marco.
      await page.unroute(`https://${PLAYER_HOST}/**`);
      await page.mouse.click(
        (notice?.x ?? 0) + (notice?.width ?? 0) / 2,
        (notice?.y ?? 0) + (notice?.height ?? 0) / 2,
      );
      await expect(playerFrame(page)).toHaveCSS("opacity", "1");
    });

    test("al fallar con la página bajada, el foco vuelve sin moverla", async ({
      page,
    }) => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(`https://${PLAYER_HOST}/**`, async (route) => {
        await held;
        await route.abort("connectionrefused");
      });
      await openTip(page, "vertical");
      await playButton(page).click();
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo(0, document.body.scrollHeight);
      });
      const scrolledTo = await page.evaluate(() => window.scrollY);

      release();

      await expect(playButton(page)).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolledTo);
    });
  });

  test("si falla cuando el foco ya está en otra parte, no se lo quita", async ({
    page,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`https://${PLAYER_HOST}/**`, async (route) => {
      await held;
      await route.abort("connectionrefused");
    });
    await openTip(page, "vertical");
    await playButton(page).click();
    const next = page.getByRole("link", { name: "Siguiente" });
    await next.focus();

    release();

    await expect(playButton(page)).toBeVisible();
    await expect(next).toBeFocused();
  });

  test("si Bunny no responde a tiempo, se puede reintentar", async ({
    page,
  }) => {
    await page.route(`https://${PLAYER_HOST}/**`, () => undefined);
    await openTip(page, "vertical");

    await playButton(page).click();

    await expect(playButton(page)).toBeFocused({
      timeout: REACH_TIMEOUT_MS + 5_000,
    });
    await expect(playerFrame(page)).toHaveCount(0);
  });

  test.describe("sin JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("reproducir lleva a la página del video", async ({ page }) => {
      await page.goto(`${APP_URL}/tips/${find("vertical").slug}`);

      await page.getByRole("link", { name: "Reproducir video" }).click();

      await expect(page.getByText("Reproductor de prueba")).toBeVisible();
    });
  });

  test("al pasar al siguiente, el otro empieza sin reproducir", async ({
    page,
  }) => {
    await openTip(page, "vertical");
    await playButton(page).click();
    await expect(playerFrame(page)).toHaveCount(1);

    await page.getByRole("link", { name: "Siguiente" }).click();

    await expect(page).toHaveURL(new RegExp(`${find("horizontal").slug}$`));
    await expect(playerFrame(page)).toHaveCount(0);
    await expect(playButton(page)).toBeVisible();
  });

  for (const [name, ratio] of [
    ["vertical", 9 / 16],
    ["horizontal", 16 / 9],
  ] as const) {
    test(`el tip ${name} reserva su espacio antes de que llegue la miniatura`, async ({
      page,
    }) => {
      await page.route(
        "https://miniaturas.prueba.volleytip.test/**",
        () => undefined,
      );
      await page.goto(`${APP_URL}/tips/${find(name).slug}`, {
        waitUntil: "domcontentloaded",
      });
      const frame = playButton(page);
      await expect(frame).toBeVisible();

      await expect
        .poll(async () => {
          const box = await frame.boundingBox();
          return box === null ? 0 : box.width / box.height;
        })
        .toBeCloseTo(ratio, 1);
    });
  }
}

function describeJourney(): void {
  test("AC-025: 'Anterior' y 'Siguiente' recorren el fundamento", async ({
    page,
  }) => {
    await openTip(page, "primero");
    await expect(page.getByText("Tip 1 de 4")).toBeVisible();
    await expect(page.getByRole("link", { name: "Anterior" })).toHaveCount(0);

    for (const [position, name] of SERIES.entries()) {
      if (position === 0) continue;
      await page.getByRole("link", { name: "Siguiente" }).click();
      await expect(page).toHaveURL(new RegExp(`${find(name).slug}$`));
      await expect(page.getByText(`Tip ${position + 1} de 4`)).toBeVisible();
    }

    await expect(page.getByRole("link", { name: "Siguiente" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Anterior" })).toBeVisible();
  });

  test("las migajas llevan al listado filtrado por el fundamento", async ({
    page,
  }) => {
    await openTip(page, "vertical");

    await page
      .getByRole("navigation", { name: "Ruta" })
      .getByRole("link", { name: "Ataque" })
      .click();

    await expect(page).toHaveURL(/\/tips\?fundamento=ataque$/);
    await expect(
      page.getByRole("heading", { name: "4 resultados" }),
    ).toBeVisible();
  });

  test("cambiar de idioma deja en el mismo tip", async ({ page }) => {
    await openTip(page, "vertical");

    await page
      .getByRole("banner")
      .getByRole("link", { name: "English" })
      .click();

    await expect(page).toHaveURL(
      new RegExp(`/en/tips/${find("vertical").slug}$`),
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Line attack with a fully extended arm",
    );
  });

  test("el documento trae título, canónica, imagen para compartir y datos del video", async ({
    page,
  }) => {
    await openTip(page, "vertical");
    const slug = find("vertical").slug;

    await expect(page).toHaveTitle(
      "Remate en línea con el brazo extendido · VolleyTip",
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${TEST_ENV.SITE_ORIGIN}/tips/${slug}`,
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      "https://miniaturas.prueba.volleytip.test/uno.jpg",
    );
    const jsonLd = await page
      .locator('script[type="application/ld+json"]')
      .textContent();
    expect(JSON.parse(jsonLd ?? "")).toMatchObject({
      "@type": "VideoObject",
      duration: "PT42S",
    });
  });

  test("un tip que no es público responde 404 con la página del sitio", async ({
    page,
  }) => {
    const draft = await tips.insert({ status: "draft" });
    const scheduled = await tips.insert({ publishedAt: daysFromNow(3) });
    const retired = await tips.insert({ status: "retired" });

    for (const slug of [draft.slug, scheduled.slug, retired.slug, "no-hay"]) {
      const response = await page.goto(`${APP_URL}/tips/${slug}`);

      expect(response?.status(), slug).toBe(404);
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(
        page.locator('link[rel="canonical"], link[rel="alternate"]'),
        slug,
      ).toHaveCount(0);
    }
  });

  test.describe("en celular", () => {
    test.use({ viewport: PHONE });

    test("un título con una palabra larguísima no desborda la página", async ({
      page,
    }) => {
      const title = `#${"recepcionperfecta".repeat(5)}`;
      const tip = await tips.insert({
        fundamental: "block",
        translations: { es: { title } },
      });
      await page.goto(`${APP_URL}/tips/${tip.slug}`);
      await waitForSettledPage(page);

      await expectAccessibleWithoutOverflow(page);
    });

    test("un fundamento de nombre corto también mide 44 px en las migajas", async ({
      page,
    }) => {
      const tip = await tips.insert({ fundamental: "block" });
      await page.goto(`${APP_URL}/en/tips/${tip.slug}`);
      await waitForSettledPage(page);

      const box = await page
        .getByRole("navigation", { name: "Breadcrumb" })
        .getByRole("link", { name: "Block" })
        .boundingBox();

      expect(box?.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    });

    test("los enlaces de la página miden 44 px o más", async ({ page }) => {
      await openTip(page, "vertical");
      const targets = [
        playButton(page),
        page.getByRole("link", { name: "Anterior" }),
        page.getByRole("link", { name: "Siguiente" }),
        page.getByRole("link", { name: "Ver los 4 tips de ataque" }),
        ...(await page
          .getByRole("navigation", { name: "Ruta" })
          .getByRole("link")
          .all()),
      ];

      for (const target of targets) {
        const box = await target.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
        expect(box?.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      }
    });
  });
}

export function describeTipPage(): void {
  test.describe("la página de un tip", () => {
    test.beforeAll(async () => {
      database = connectToLocalDatabase();
      tips = createTipRows(database, PREFIX);
      // Por si una corrida cortada dejó los suyos.
      await tips.removeAll();
      await seedSeries();
    });

    test.afterAll(async () => {
      await tips.removeAll();
      await database.end();
    });

    describeAccessibility();
    describePlayer();
    describeJourney();
  });
}
