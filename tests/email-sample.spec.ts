/**
 * La plantilla común de los correos (#164) en su muestra `/dev/correos`:
 * accesibilidad, desborde y zonas de toque de la página y de cada correo solo,
 * en cada franja y en los dos idiomas, también a 320 px, que es lo que dejan
 * algunos clientes de correo. Las capturas viven en ui.spec.ts.
 */
import AxeBuilder from "@axe-core/playwright";

import { EMAIL_BAND_PARAMS, openEmailSamples } from "./support/email-sample";
import { expect, test, type Page } from "./support/test";

const MIN_TOUCH_TARGET = 44;
const EMAIL_WIDTHS = [320, 360, 390, 600, 1440] as const;
const PAGE_VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const LANGUAGES = ["es", "en"] as const;

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

async function expectNoOverflow(page: Page): Promise<void> {
  for (const frame of page.frames()) {
    const overflows = await frame.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflows, frame.url()).toBe(false);
  }
}

for (const viewport of PAGE_VIEWPORTS) {
  test.describe(`muestra de correos @ ${viewport.width}`, () => {
    test.use({ viewport });

    for (const band of EMAIL_BAND_PARAMS) {
      test(`la franja ${band} es accesible, sin desborde`, async ({ page }) => {
        await openEmailSamples(page, `?franja=${band}`);

        await expectNoOverflow(page);
        await expectNoViolations(page);
      });
    }

    test("los enlaces y la versión de texto se pueden tocar", async ({
      page,
    }) => {
      await openEmailSamples(page, "");

      const targets = page.locator("main nav a, main summary");
      const heights = await targets.evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().height),
      );

      expect(heights.length).toBeGreaterThan(0);
      for (const height of heights) {
        expect(height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      }
    });

    test("deja ver la versión de texto de cada idioma", async ({ page }) => {
      await openEmailSamples(page, "");

      const sample = page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name: "sample" }) });
      await sample.getByText("Ver en texto plano (Español)").click();
      await sample.getByText("Ver en texto plano (English)").click();

      await expect(sample.locator("pre[lang=es]")).toContainText(
        "Visitar volleytip.com: https://",
      );
      await expect(sample.locator("pre[lang=en]")).toContainText(
        "Visit volleytip.com: https://",
      );
      await expectNoOverflow(page);
      await expectNoViolations(page);
    });
  });
}

test("cada franja de la dirección llega a los correos", async ({ page }) => {
  await openEmailSamples(page, "");

  await page.getByRole("link", { name: "Rojo" }).click();

  await expect(page).toHaveURL("/dev/correos?franja=rojo");
  await expect(page.locator("iframe").first()).toHaveAttribute(
    "src",
    /franja=rojo/,
  );
});

for (const width of EMAIL_WIDTHS) {
  for (const language of LANGUAGES) {
    for (const band of EMAIL_BAND_PARAMS) {
      test(`el correo (${language}) en ${band} a ${width}px es accesible y cabe`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });

        await page.goto(
          `/dev/correos/vista?plantilla=sample&idioma=${language}&franja=${band}`,
        );

        await expectNoOverflow(page);
        await expectNoViolations(page);
      });
    }
  }
}

test("una palabra larguísima no ensancha el correo a 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/dev/correos/vista?plantilla=sample&idioma=es");

  // El selector del botón tiene que encontrarlo, o quedaría sin probar.
  await expect(page.locator("a[style*='999px']")).toHaveCount(1);

  // Lo que pondría una plantilla con un nombre o una dirección sin espacios.
  await page.evaluate((long) => {
    for (const element of document.querySelectorAll(
      "h1, p, a[style*='999px']",
    )) {
      element.textContent = long;
    }
  }, "a".repeat(120));

  await expectNoOverflow(page);
});

test("sin imágenes el correo muestra el nombre y se lee completo", async ({
  page,
}) => {
  await page.route("**/brand/wordmark.png", (route) => route.abort());
  await page.setViewportSize({ width: 320, height: 800 });

  await page.goto("/dev/correos/vista?plantilla=sample&idioma=es");

  await expect(page.getByRole("img", { name: "volleytip" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Visitar volleytip.com" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "+57 314 648 6275" }),
  ).toBeVisible();
});
