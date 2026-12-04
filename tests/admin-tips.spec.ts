/**
 * "Tips" del panel (#153, #154 y #155): accesibilidad, desborde y zonas de
 * toque de la lista, sus dos estados vacíos, "Nuevo tip", el editor (borrador,
 * con errores, publicado y programado) y el importador de Bunny (con videos,
 * vacío, con Bunny caído, con el resultado y sin elegir nada), en los cuatro
 * anchos y los dos idiomas.
 * También el recorrido contra la base: llegar desde el menú, crear un
 * borrador, filtrar, y guardar sin conexión. Publicar, que cambia el sitio, va
 * en admin-tips-writes.spec.ts. Las capturas están en ui.spec.ts.
 */
import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { connectToLocalDatabase, type Database } from "../src/testing/database";
import { FAKE_BUNNY_VIDEOS } from "../src/testing/fake-bunny-stream.server";
import {
  createTipRows,
  daysFromNow,
  type TipRows,
} from "../src/testing/tip-rows";
import { waitForSettledPage } from "./support/page-ready";
import { expect, test } from "./support/panel-session";

const MIN_TOUCH_TARGET = 44;
const SIDEBAR_FROM_WIDTH = 768;
/** Holgura para lo que todavía crezca después de medir la página. */
const SPARE_HEIGHT = 200;
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const NOT_FOUND_STATUS = 404;
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const STATES = [
  "lista",
  "vacia",
  "sin-resultados",
  "borradores",
  "borradores-guardado",
  "borradores-rechazo",
  "borradores-publicado",
  "nuevo",
  "errores",
  "borrador",
  "editor-errores",
  "publicado",
  "programado",
  "importar",
  "importar-vacio",
  "importar-error",
  "importar-hecho",
  "importar-sin-elegir",
  "importar-filtrado",
  "importar-sin-resultados",
] as const;

async function expectAccessibleWithoutOverflow(page: Page): Promise<void> {
  const overflows = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflows).toBe(false);
  // Con la ventana tan alta como la página, la barra inferior fija no tapa a
  // medias ningún control: axe lo contaría como una zona de toque pequeña.
  const width = page.viewportSize()?.width ?? 0;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForSettledPage(page);
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  await page.setViewportSize({ width, height: height + SPARE_HEIGHT });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

async function expectTouchTargets(page: Page): Promise<void> {
  const boxes = await page
    .getByRole("main")
    .locator("button, a[href], input:not([type=hidden]), select, textarea")
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility())
        // Una casilla se toca por su etiqueta entera.
        .map((element) =>
          element.matches("input[type=checkbox]")
            ? (element.closest("label") ?? element)
            : element,
        )
        .map((element) => ({
          text: element.textContent,
          height: element.getBoundingClientRect().height,
        })),
    );
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.height, box.text ?? "").toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  }
}

/** Nadie borra tips por la API: la limpieza va por la conexión directa. */
async function removeTipsTitled(mark: string): Promise<void> {
  const database = connectToLocalDatabase();
  try {
    await database`
      delete from public.tips as tip
      using public.tip_translations as translation
      where translation.tip_id = tip.id
        and translation.title like ${`%${mark}%`}
    `;
  } finally {
    await database.end();
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`tips del panel @ ${viewport.width}`, () => {
    test.use({ viewport });

    for (const state of STATES) {
      for (const path of ["/dev/tips-panel", "/en/dev/tips-panel"]) {
        test(`${path} en estado ${state} es accesible`, async ({ page }) => {
          await page.goto(`${path}?estado=${state}`);
          await page.waitForLoadState("networkidle");

          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectTouchTargets(page);
          await expectAccessibleWithoutOverflow(page);
        });
      }
    }

    for (const path of ["/dev/tips-panel", "/en/dev/tips-panel"]) {
      test(`${path} con una selección parcial es accesible`, async ({
        page,
      }) => {
        await page.goto(`${path}?estado=importar`);
        await waitForSettledPage(page);
        await page.waitForLoadState("networkidle");

        await page.locator('[data-import-video="ready"] input').first().check();

        await expect(
          page.getByRole("button", { name: /\(1\)$/ }),
        ).toBeVisible();
        await expectTouchTargets(page);
        await expectAccessibleWithoutOverflow(page);
      });
    }

    test("un admin llega a la lista desde el menú", async ({
      page,
      signInToPanel,
    }) => {
      await signInToPanel({ role: "admin" });
      const hasSidebar = viewport.width >= SIDEBAR_FROM_WIDTH;
      await page.goto(hasSidebar ? "/admin" : "/admin/mas");
      await waitForSettledPage(page);

      await page
        .getByRole(hasSidebar ? "complementary" : "main")
        .getByRole("link", { name: "Tips", exact: true })
        .click();

      await expect(page).toHaveURL("/admin/tips");
      await expect(
        page.getByRole("heading", { level: 1, name: "Tips" }),
      ).toBeVisible();
    });

    test("un tip que no existe responde 404 dentro de la cáscara", async ({
      page,
      signInToPanel,
    }) => {
      await signInToPanel({ role: "admin" });

      const response = await page.goto(`/admin/tips/${MISSING_ID}`);

      expect(response?.status()).toBe(NOT_FOUND_STATUS);
      await expect(
        page.getByRole("heading", { level: 1, name: "Ese tip no existe" }),
      ).toBeVisible();
      await expect(
        page.getByRole("main").getByRole("link", { name: "Volver a los tips" }),
      ).toBeVisible();
      await expectAccessibleWithoutOverflow(page);
    });
  });
}

test.describe("tips del panel: filtros antes de responder", () => {
  test("lo escrito antes de que cargue JavaScript se conserva", async ({
    page,
  }) => {
    // Los módulos esperan a que la prueba los suelte.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => /\.(tsx?|jsx?)$/.test(url.pathname),
      async (route) => {
        await held;
        await route.continue();
      },
    );
    await page.goto("/dev/tips-panel?estado=lista", { waitUntil: "commit" });
    const search = page.getByLabel("Buscar por título");
    await search.fill("saque");

    release();
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");

    await expect(search).toHaveValue("saque");
  });
});

test.describe("tips del panel: crear contra la base", () => {
  const mark = randomUUID().slice(0, 8);

  test.afterAll(async () => {
    await removeTipsTitled(mark);
  });

  for (const javaScriptEnabled of [true, false]) {
    const how = javaScriptEnabled ? "con" : "sin";

    test.describe(`${how} JavaScript`, () => {
      test.use({ javaScriptEnabled });

      test("rechaza el vacío, crea el borrador y los filtros sobreviven a la recarga", async ({
        page,
        signInToPanel,
      }) => {
        const title = `Recepción ${how} ${mark}`;
        await signInToPanel({ role: "admin" });
        await page.goto("/admin/tips/nuevo");
        if (javaScriptEnabled) await page.waitForLoadState("networkidle");
        const field = page.getByLabel("Título en español");
        const save = page.getByRole("button", { name: "Guardar borrador" });

        await save.click();

        await expect(page.getByText("Escribe un título.")).toBeVisible();

        await field.fill(title);
        await save.click();

        await expect(page).toHaveURL(/\/admin\/tips\/[0-9a-f-]{36}$/);
        await expect(
          page.getByRole("heading", { level: 1, name: title }),
        ).toBeVisible();
        await expect(page.getByLabel("Dirección del tip")).toHaveValue(
          `recepcion-${how}-${mark}`,
        );

        await page.goto("/admin/tips");
        if (javaScriptEnabled) await page.waitForLoadState("networkidle");
        await page.getByLabel("Buscar por título").fill(`recepcion ${how}`);
        await page.getByLabel("Estado").selectOption("draft");
        await page.getByRole("button", { name: "Filtrar" }).click();

        await expect(page).toHaveURL(/estado=draft/);
        await page.reload();
        await expect(page.getByLabel("Estado")).toHaveValue("draft");
        await expect(page.getByLabel("Buscar por título")).toHaveValue(
          `recepcion ${how}`,
        );
        await expect(page.getByRole("link", { name: title })).toBeVisible();
      });
    });
  }
});

test.describe("importar de Bunny: el borde de las tarjetas", () => {
  // El puntero queda encima de lo que se acaba de tocar: el paso por encima no
  // puede tapar el borde de lo elegido ni el de lo presionado.
  test("elegida y presionada se ven también con el puntero encima", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dev/tips-panel?estado=importar");
    await waitForSettledPage(page);
    const card = page.locator('[data-import-video="ready"] label').first();
    const night = "rgb(20, 10, 53)";
    const indigo = "rgb(34, 23, 97)";
    const lineLight = "rgb(238, 244, 245)";

    await card.hover();
    await expect(card).toHaveCSS("border-top-color", lineLight);
    await page.mouse.down();
    await expect(card).toHaveCSS("border-top-color", indigo);
    await page.mouse.up();

    await expect(card.getByRole("checkbox")).toBeChecked();
    await expect(card).toHaveCSS("border-top-color", night);
  });
});

test.describe("importar de Bunny: elegir y cuadrícula", () => {
  const COLUMNS_BY_WIDTH = [
    { width: 360, columns: 2 },
    { width: 390, columns: 2 },
    { width: 768, columns: 3 },
    { width: 1440, columns: 4 },
  ] as const;

  async function openImporter(page: Page): Promise<void> {
    await page.goto("/dev/tips-panel?estado=importar");
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
  }

  for (const { width, columns } of COLUMNS_BY_WIDTH) {
    test(`a ${String(width)} px los videos van en ${String(columns)} columnas`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openImporter(page);

      const lefts = await page
        .locator("[data-import-video]")
        .evaluateAll((items) =>
          items.map((item) => Math.round(item.getBoundingClientRect().left)),
        );

      expect(new Set(lefts).size).toBe(columns);
    });
  }

  test("la casilla de la página marca los listos, queda a medias y los cuenta", async ({
    page,
  }) => {
    await openImporter(page);
    const pickPage = page.getByRole("checkbox", {
      name: "Elegir los de esta página",
    });
    const ready = page.locator('[data-import-video="ready"] input');
    const blocked = page.locator(
      '[data-import-video]:not([data-import-video="ready"]) input',
    );
    await expect(
      page.getByRole("button", { name: "Importar elegidos", exact: true }),
    ).toBeVisible();

    await pickPage.check();

    await expect(ready.first()).toBeChecked();
    await expect(ready.last()).toBeChecked();
    await expect(blocked.first()).not.toBeChecked();
    await expect(
      page.getByRole("button", { name: "Importar elegidos (2)" }),
    ).toBeVisible();

    await ready.first().uncheck();

    expect(
      await pickPage.evaluate((box: HTMLInputElement) => box.indeterminate),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "Importar elegidos (1)" }),
    ).toBeVisible();

    await pickPage.check();
    await pickPage.uncheck();

    await expect(ready.first()).not.toBeChecked();
    await expect(
      page.getByRole("button", { name: "Importar elegidos", exact: true }),
    ).toBeVisible();
  });

  test("con el teclado se llega a la casilla de la página y a cada tarjeta y se marcan con Espacio", async ({
    page,
  }) => {
    await openImporter(page);
    const pickPage = page.getByRole("checkbox", {
      name: "Elegir los de esta página",
    });

    await pickPage.focus();
    await page.keyboard.press("Space");
    await expect(pickPage).toBeChecked();
    await page.keyboard.press("Space");
    await expect(pickPage).not.toBeChecked();

    await page.keyboard.press("Tab");
    const first = page.locator('[data-import-video="ready"] input').first();
    await expect(first).toBeFocused();
    await page.keyboard.press("Space");
    await expect(first).toBeChecked();
    await expect(
      page.getByRole("button", { name: "Importar elegidos (1)" }),
    ).toBeVisible();
  });

  for (const { width } of COLUMNS_BY_WIDTH) {
    test(`a ${String(width)} px ningún texto se sale de su tarjeta`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openImporter(page);
      const cards = page.locator("[data-import-video]");
      // Sin tarjetas no habría nada que medir y la prueba pasaría en falso.
      await expect(cards.first()).toBeVisible();

      const overflowing = await cards.evaluateAll((cards) =>
        cards.flatMap((card) => {
          const { left, right } = card.getBoundingClientRect();
          return Array.from(card.querySelectorAll("span"))
            .filter((piece) => piece.children.length === 0)
            .filter((piece) => {
              const box = piece.getBoundingClientRect();
              return box.left < left - 1 || box.right > right + 1;
            })
            .map((piece) => piece.textContent);
        }),
      );

      expect(overflowing).toEqual([]);
    });
  }

  test("ofrece Importar todos con su número", async ({ page }) => {
    await openImporter(page);

    await expect(
      page.getByRole("button", { name: "Importar todos (98)" }),
    ).toBeVisible();
  });
});

test.describe("importar de Bunny: los selectores de los filtros", () => {
  for (const width of [768, 1280, 1440]) {
    for (const path of ["/dev/tips-panel", "/en/dev/tips-panel"]) {
      test(`${path} a ${width} px ninguno recorta su opción más larga`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${path}?estado=importar`);
        await waitForSettledPage(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });

        const clipped = await page
          .getByRole("search")
          .locator("select")
          .evaluateAll((selects: HTMLSelectElement[]) =>
            selects
              .filter((select) => {
                const shown = select.getBoundingClientRect().width;
                // Con `auto` mide lo que pide su opción más larga.
                select.style.width = "auto";
                const needed = select.getBoundingClientRect().width;
                select.style.width = "";
                return shown < needed;
              })
              .map((select) => select.name),
          );

        expect(clipped).toEqual([]);
      });
    }
  }
});

test.describe("importar de Bunny: reintentar", () => {
  /** Abre la pantalla con Bunny caído y retiene la navegación siguiente. */
  async function openAndHoldNavigation(page: Page): Promise<void> {
    await page.goto("/dev/tips-panel?estado=importar-error");
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
    await page.route(
      (url) => url.pathname.endsWith(".data"),
      () => new Promise<void>(() => undefined),
    );
  }

  test("el botón dice que está reintentando", async ({ page }) => {
    await openAndHoldNavigation(page);

    await page.getByRole("button", { name: "Reintentar" }).click();

    await expect(page.getByRole("main").locator("button")).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  test("irse a otra pantalla no lo anuncia como un reintento", async ({
    page,
  }) => {
    await openAndHoldNavigation(page);
    const pending = page.waitForRequest((request) =>
      new URL(request.url()).pathname.endsWith(".data"),
    );

    await page.getByRole("link", { name: "Volver a los tips" }).click();
    await pending;

    await expect(page.getByText("Reintentando…")).toHaveCount(0);
    await expect(page.getByRole("main").locator("button")).not.toHaveAttribute(
      "aria-busy",
      "true",
    );
  });
});

test.describe("editor de tips: pestañas con teclado", () => {
  test("las flechas, Inicio y Fin cambian de idioma sin perder lo escrito", async ({
    page,
  }) => {
    await page.goto("/dev/tips-panel?estado=borrador");
    await waitForSettledPage(page);
    const spanish = page.getByRole("tab", { name: /Español/ });
    const english = page.getByRole("tab", { name: /English/ });
    await expect(spanish).toHaveAccessibleName(/con texto/);
    await expect(english).toHaveAccessibleName(/sin texto/);
    await expect(spanish).toHaveAttribute("aria-selected", "true");

    await spanish.focus();
    await page.keyboard.press("ArrowRight");

    await expect(english).toBeFocused();
    await expect(english).toHaveAttribute("aria-selected", "true");
    await page.getByLabel("Título (English)").fill("Float serve");
    await english.focus();
    await page.keyboard.press("Home");
    await expect(spanish).toBeFocused();
    await expect(page.getByLabel("Título (English)")).toBeHidden();
    await page.keyboard.press("End");
    await expect(page.getByLabel("Título (English)")).toHaveValue(
      "Float serve",
    );
    await page.keyboard.press("ArrowLeft");
    await expect(spanish).toBeFocused();
  });
});

test.describe("editor de tips: sin conexión", () => {
  const PREFIX = "prueba-editor-sin-red";
  let database: Database;
  let tips: TipRows;

  test.beforeAll(() => {
    database = connectToLocalDatabase();
    tips = createTipRows(database, PREFIX);
  });

  test.afterAll(async () => {
    await tips.removeAll();
    await database.end();
  });

  // Programado: ofrece "Retirar" sin salir en el listado público.
  test('"Retirar" sin conexión avisa y deja el tip como estaba', async ({
    page,
    context,
    signInToPanel,
  }) => {
    const tip = await tips.insert({ publishedAt: daysFromNow(30) });
    await signInToPanel({ role: "admin" });
    await page.goto(`/admin/tips/${tip.id}`);
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);

    await page.getByRole("button", { name: "Retirar" }).click();

    await expect(page.getByRole("alert")).toContainText("No se pudo enviar");
    await expect(page.locator('[data-tip-state="scheduled"]')).toBeVisible();
  });

  for (const button of ["Guardar borrador", "Publicar", "Destacar este tip"]) {
    test(`"${button}" sin conexión conserva lo escrito`, async ({
      page,
      context,
      signInToPanel,
    }) => {
      const tip = await tips.insert({ status: "draft", publishedAt: null });
      await signInToPanel({ role: "admin" });
      await page.goto(`/admin/tips/${tip.id}`);
      await waitForSettledPage(page);
      // El código de las rutas de los botones se trae por adelantado.
      await page.waitForLoadState("networkidle");
      const field = page.getByLabel("Frase de logro (Español)");
      await field.fill("Lo escrito sin red");
      await context.setOffline(true);

      await page.getByRole("button", { name: button }).click();

      await expect(page.getByRole("alert")).toContainText("No se pudo enviar");
      await expect(field).toHaveValue("Lo escrito sin red");
      await expect(page).toHaveURL(`/admin/tips/${tip.id}`);
    });
  }
});

test.describe("editor de tips: envíos seguidos sin recargar", () => {
  const PREFIX = "prueba-editor-seguidos";
  let database: Database;
  let tips: TipRows;

  test.beforeAll(() => {
    database = connectToLocalDatabase();
    tips = createTipRows(database, PREFIX);
  });

  test.afterAll(async () => {
    await tips.removeAll();
    await database.end();
  });

  async function openDraft(
    page: Page,
    keys: readonly string[] = [],
  ): Promise<string> {
    const tip = await tips.insert({
      status: "draft",
      publishedAt: null,
      translations: { es: { title: "Saque", keys } },
    });
    await page.goto(`/admin/tips/${tip.id}`);
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
    return tip.id;
  }

  async function saveDraft(page: Page): Promise<void> {
    const answer = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await answer;
    await page.waitForLoadState("networkidle");
  }

  async function expectKeys(
    page: Page,
    tipId: string,
    keys: readonly [string, string, string],
  ): Promise<void> {
    for (const [index, key] of keys.entries()) {
      await expect(page.getByLabel(`Clave ${index + 1} (Español)`)).toHaveValue(
        key,
      );
    }
    await expect
      .poll(async () => {
        const [row] = await database<{ keys: string[] }[]>`
          select keys from public.tip_translations
          where tip_id = ${tipId} and locale = 'es'
        `;
        return row?.keys;
      })
      .toEqual(keys.filter((key) => key !== ""));
  }

  test("una sola clave escrita en el segundo campo no se duplica", async ({
    page,
    signInToPanel,
  }) => {
    await signInToPanel({ role: "admin" });
    const tipId = await openDraft(page);
    await page.getByLabel("Clave 2 (Español)").fill("Mano firme");

    await saveDraft(page);
    await expectKeys(page, tipId, ["Mano firme", "", ""]);
    await saveDraft(page);

    await expectKeys(page, tipId, ["Mano firme", "", ""]);
  });

  test("borrar la primera clave no pierde las otras", async ({
    page,
    signInToPanel,
  }) => {
    await signInToPanel({ role: "admin" });
    const tipId = await openDraft(page, ["Uno", "Dos", "Tres"]);
    await page.getByLabel("Clave 1 (Español)").fill("");

    await saveDraft(page);
    await expectKeys(page, tipId, ["Dos", "Tres", ""]);
    await saveDraft(page);

    await expectKeys(page, tipId, ["Dos", "Tres", ""]);
  });

  /** Detiene los envíos del editor hasta que la prueba los suelte. */
  async function holdSaves(page: Page, tipId: string): Promise<() => void> {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname.startsWith(`/admin/tips/${tipId}`),
      async (route) => {
        if (route.request().method() === "POST") await held;
        await route.continue();
      },
    );
    return release;
  }

  // Guardar sin la primera clave corre las otras dos de campo. Lo que se
  // escribiera en una mientras tanto quedaría en el campo equivocado.
  for (const keyNumber of [2, 3]) {
    test(`la clave ${keyNumber} no se puede cambiar mientras se guarda`, async ({
      page,
      signInToPanel,
    }) => {
      await signInToPanel({ role: "admin" });
      const tipId = await openDraft(page, ["Uno", "Dos", "Tres"]);
      const release = await holdSaves(page, tipId);
      const key = page.getByLabel(`Clave ${keyNumber} (Español)`);
      const typedBefore = await key.inputValue();
      await page.getByLabel("Clave 1 (Español)").fill("");
      await page.getByRole("button", { name: "Guardar borrador" }).click();

      await expect(key).not.toBeEditable();
      await key.focus();
      await page.keyboard.type(" corregida");
      await expect(key).toHaveValue(typedBefore);

      release();
      await expect(key).toBeEditable();
      await expectKeys(page, tipId, ["Dos", "Tres", ""]);
      await saveDraft(page);

      await expectKeys(page, tipId, ["Dos", "Tres", ""]);
    });
  }

  test("las claves se pueden volver a escribir cuando termina de guardar", async ({
    page,
    signInToPanel,
  }) => {
    await signInToPanel({ role: "admin" });
    const tipId = await openDraft(page, ["Uno", "Dos", "Tres"]);
    await page.getByLabel("Clave 1 (Español)").fill("");
    await saveDraft(page);

    await page.getByLabel("Clave 2 (Español)").fill("Corregida");
    await saveDraft(page);

    await expectKeys(page, tipId, ["Dos", "Corregida", ""]);
  });

  test("un guardado rechazado deja las claves como se escribieron", async ({
    page,
    signInToPanel,
  }) => {
    await signInToPanel({ role: "admin" });
    await openDraft(page, ["Uno", "Dos", "Tres"]);
    await page.getByLabel("Clave 2 (Español)").fill("Otra");
    await page.getByLabel("Título (Español)").fill("");

    await saveDraft(page);

    await expect(page.getByLabel("Clave 2 (Español)")).toBeEditable();
    await expect(page.getByLabel("Clave 2 (Español)")).toHaveValue("Otra");
  });

  test("el aviso de un envío se quita cuando se hace otro", async ({
    page,
    signInToPanel,
  }) => {
    await signInToPanel({ role: "admin" });
    await openDraft(page);
    await page.getByLabel("Clave 1 (Español)").fill("Uno");
    await saveDraft(page);
    await expect(page.getByText("Cambios guardados.")).toBeVisible();

    await page.getByRole("button", { name: "Destacar este tip" }).click();

    await expect(page.getByText(/Ahora es el tip destacado/)).toBeVisible();
    await expect(page.getByText("Cambios guardados.")).toHaveCount(0);

    await saveDraft(page);

    await expect(page.getByText(/Ahora es el tip destacado/)).toHaveCount(0);
  });

  test("el foco va al error de la pestaña a la vista", async ({
    page,
    signInToPanel,
  }) => {
    await signInToPanel({ role: "admin" });
    // Con video listo: el primer error está en los textos.
    const video = FAKE_BUNNY_VIDEOS.find(({ status }) => status === "ready");
    if (video === undefined) throw new Error("No hay un video listo");
    const tip = await tips.insert({
      status: "draft",
      publishedAt: null,
      bunnyVideoId: video.id,
    });
    await page.goto(`/admin/tips/${tip.id}`);
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Título (Español)").fill("");
    await page.getByRole("tab", { name: /English/ }).click();
    const english = page.getByLabel("Título (English)");
    await english.fill("a".repeat(121));

    await page.getByRole("button", { name: "Publicar", exact: true }).click();

    await expect(english).toBeFocused();
  });
});
