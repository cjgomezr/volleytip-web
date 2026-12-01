/**
 * "Plantillas de respuesta" del panel (#168): accesibilidad, desborde y zonas
 * de toque de la lista, la lista vacía y el editor, en los cuatro anchos y los
 * dos idiomas, y cómo se llega a ellas. No escriben nada: lo que cambia la
 * base vive en admin-reply-templates-writes.spec.ts y las capturas, en
 * ui.spec.ts.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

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
const STATES = ["lista", "vacia", "nueva", "editor", "errores"] as const;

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
    .locator("button, a[href], input:not([type=hidden]), textarea, select")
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

for (const viewport of VIEWPORTS) {
  test.describe(`plantillas de respuesta @ ${viewport.width}`, () => {
    test.use({ viewport });

    for (const state of STATES) {
      for (const path of ["/dev/plantillas", "/en/dev/plantillas"]) {
        test(`${path} en estado ${state} es accesible`, async ({ page }) => {
          await page.goto(`${path}?estado=${state}`);
          await page.waitForLoadState("networkidle");

          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectTouchTargets(page);
          await expectAccessibleWithoutOverflow(page);
        });
      }
    }

    test("un admin llega desde el menú y ve las iniciales", async ({
      page,
      signInToPanel,
    }) => {
      await signInToPanel({ role: "admin" });
      const hasSidebar = viewport.width >= SIDEBAR_FROM_WIDTH;
      await page.goto(hasSidebar ? "/admin" : "/admin/mas");
      await waitForSettledPage(page);

      await page
        .getByRole(hasSidebar ? "complementary" : "main")
        .getByRole("link", { name: "Plantillas de respuesta" })
        .click();

      await expect(page).toHaveURL("/admin/plantillas");
      await expect(
        page.getByRole("heading", { level: 3, name: "Información de camps" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { level: 3, name: "Camp information" }),
      ).toBeVisible();
    });

    test("un id que no existe responde 404 dentro de la cáscara", async ({
      page,
      signInToPanel,
    }) => {
      await signInToPanel({ role: "admin" });

      const response = await page.goto(`/admin/plantillas/${MISSING_ID}`);

      expect(response?.status()).toBe(NOT_FOUND_STATUS);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Esa plantilla no existe",
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("main").getByRole("link", {
          name: "Volver a las plantillas",
        }),
      ).toBeVisible();
      await expectAccessibleWithoutOverflow(page);
    });
  });
}
