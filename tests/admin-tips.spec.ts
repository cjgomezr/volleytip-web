/**
 * "Tips" del panel (#153): accesibilidad, desborde y zonas de toque de la
 * lista, sus dos estados vacíos, "Nuevo tip" y el borrador, en los cuatro
 * anchos y los dos idiomas. También el recorrido contra la base: llegar desde
 * el menú, crear un borrador y filtrar. Las capturas están en ui.spec.ts.
 */
import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { connectToLocalDatabase } from "../src/testing/database";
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
  "nuevo",
  "errores",
  "borrador",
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
    .locator("button, a[href], input:not([type=hidden]), select")
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility())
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
        await expect(
          page.getByText(`recepcion-${how}-${mark}`, { exact: true }),
        ).toBeVisible();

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
