/**
 * Crear, corregir, ordenar, desactivar y activar plantillas de respuesta desde
 * el panel (#168), con el teclado, con y sin JavaScript.
 *
 * Escriben en `reply_templates`, que solo lee el panel, y solo tocan las
 * suyas: quedan al final del orden de su idioma, detrás de las iniciales.
 */
import type { Locator, Page } from "@playwright/test";

import { readLocalSupabaseStatusOnce } from "./support/local-supabase-status-once";
import { expect, test } from "./support/panel-session";
import {
  removeTestReplyTemplates,
  TEST_TEMPLATE_MARK,
} from "./support/reply-template-rows";

const FIRST = `${TEST_TEMPLATE_MARK} <b>Primera</b>`;
const SECOND = `${TEST_TEMPLATE_MARK} Segunda`;
const BODY = "Hola {nombre},\n<i>gracias</i>.";
const SEEDED_PER_LANGUAGE = 4;
const BAD_REQUEST_STATUS = 400;

// Las dos pasadas comparten la tabla: una detrás de otra.
test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
  await removeTestReplyTemplates(readLocalSupabaseStatusOnce());
});

test.afterEach(async () => {
  await removeTestReplyTemplates(readLocalSupabaseStatusOnce());
});

/** Activa un control solo con el teclado. */
async function pressOn(control: Locator): Promise<void> {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press("Enter");
}

function row(page: Page, name: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name }) });
}

/** Los nombres de las plantillas en español, en su orden. */
function spanishNames(page: Page): Locator {
  return page
    .getByRole("region", { name: "Español" })
    .getByRole("heading", { level: 3 });
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(`plantillas ${javaScriptEnabled ? "con" : "sin"} JavaScript`, () => {
    test.use({ javaScriptEnabled });

    // Sin hidratar, un envío saldría como el del navegador sin JavaScript.
    async function open(page: Page, path = "/admin/plantillas"): Promise<void> {
      await page.goto(path);
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
    }

    async function create(page: Page, name: string): Promise<void> {
      await open(page, "/admin/plantillas/nueva");
      await page.getByLabel("Nombre").fill(name);
      await page.getByLabel("Asunto").fill("Un asunto");
      await page.getByLabel("Cuerpo").fill(BODY);
      await pressOn(page.getByRole("button", { name: "Crear plantilla" }));
      await expect(page.getByText("Plantilla creada.")).toBeVisible();
    }

    test.beforeEach(async ({ signInToPanel }) => {
      await signInToPanel({ role: "admin" });
    });

    test("crea una al final de su idioma y la corrige", async ({ page }) => {
      await create(page, FIRST);

      await expect(spanishNames(page)).toHaveCount(SEEDED_PER_LANGUAGE + 1);
      await expect(spanishNames(page).last()).toHaveText(FIRST);
      await expect(
        row(page, FIRST).getByText("Activa", { exact: true }),
      ).toBeVisible();

      await row(page, FIRST)
        .getByRole("link", { name: /^Editar la plantilla/ })
        .click();
      await expect(page.getByLabel("Cuerpo")).toHaveValue(BODY);
      await expect(page.getByText("Idioma: Español")).toBeVisible();
      await expect(
        page.locator('[name="locale"]:is(select, input)'),
      ).toHaveCount(0);
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      await page.getByLabel("Asunto").fill("Otro asunto");
      await pressOn(page.getByRole("button", { name: "Guardar plantilla" }));
      await expect(page.getByText("Cambios guardados.")).toBeVisible();

      await page.reload();
      await expect(page.getByLabel("Asunto")).toHaveValue("Otro asunto");
    });

    test("un envío inválido responde 400 y conserva lo escrito", async ({
      page,
    }) => {
      await open(page, "/admin/plantillas/nueva");
      const tooLong = "a".repeat(151);
      await page.getByLabel("Nombre").fill(FIRST);
      await page.getByLabel("Asunto").fill(tooLong);
      const answer = page.waitForResponse(
        (response) => response.request().method() === "POST",
      );

      await pressOn(page.getByRole("button", { name: "Crear plantilla" }));

      expect((await answer).status()).toBe(BAD_REQUEST_STATUS);
      await expect(page.getByLabel("Asunto")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(page.getByLabel("Cuerpo")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(page.getByLabel("Nombre")).toHaveValue(FIRST);
      await expect(page.getByLabel("Asunto")).toHaveValue(tooLong);
    });

    test("dos personas a la vez no se pisan", async ({ context, page }) => {
      await create(page, FIRST);
      await row(page, FIRST)
        .getByRole("link", { name: /^Editar la plantilla/ })
        .click();
      await expect(page.getByLabel("Cuerpo")).toHaveValue(BODY);
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      const url = page.url();

      // Otra persona, en otra pestaña, cambia el cuerpo.
      const other = await context.newPage();
      await open(other, url);
      await other.getByLabel("Cuerpo").fill("Lo ajeno");
      await pressOn(other.getByRole("button", { name: "Guardar plantilla" }));
      await expect(other.getByText("Cambios guardados.")).toBeVisible();

      await page.getByLabel("Asunto").fill("Mi asunto");
      await pressOn(page.getByRole("button", { name: "Guardar plantilla" }));
      await expect(page.getByText("Cambios guardados.")).toBeVisible();
      await expect(page.getByLabel("Cuerpo")).toHaveValue("Lo ajeno");

      // La otra no ha visto "Mi asunto" y escribe encima.
      await other.getByLabel("Asunto").fill("Su asunto");
      await pressOn(other.getByRole("button", { name: "Guardar plantilla" }));
      await expect(
        other.getByText("Otra persona cambió este texto"),
      ).toBeVisible();
      await expect(other.getByLabel("Asunto")).toHaveValue("Su asunto");
      await other.close();

      await page.reload();
      await expect(page.getByLabel("Asunto")).toHaveValue("Mi asunto");
      await expect(page.getByLabel("Cuerpo")).toHaveValue("Lo ajeno");
    });

    test("sube y baja con el teclado, desactiva y vuelve a activar", async ({
      page,
    }) => {
      await create(page, FIRST);
      await create(page, SECOND);
      await open(page);
      const last = SEEDED_PER_LANGUAGE + 2;
      await expect(
        page.getByRole("button", { name: "Subir la plantilla 1 (Español)" }),
      ).toBeDisabled();
      await expect(
        page.getByRole("button", {
          name: `Bajar la plantilla ${last} (Español)`,
        }),
      ).toBeDisabled();

      await pressOn(
        page.getByRole("button", {
          name: `Subir la plantilla ${last} (Español)`,
        }),
      );

      await expect(
        page.getByText(`La plantilla quedó en la posición ${last - 1}.`),
      ).toBeVisible();
      await expect(spanishNames(page).nth(last - 2)).toHaveText(SECOND);
      if (javaScriptEnabled) {
        await expect(
          page.getByRole("button", {
            name: `Subir la plantilla ${last - 1} (Español)`,
          }),
        ).toBeFocused();
      }

      await pressOn(row(page, SECOND).getByRole("button", { name: /^Bajar/ }));
      await expect(spanishNames(page).last()).toHaveText(SECOND);
      if (javaScriptEnabled) {
        // En el último lugar "Bajar" se apaga: el foco pasa a "Subir".
        await expect(
          row(page, SECOND).getByRole("button", { name: /^Subir/ }),
        ).toBeFocused();
      }

      await pressOn(
        row(page, SECOND).getByRole("button", { name: /^Desactivar/ }),
      );
      await expect(page.getByText("Plantilla desactivada.")).toBeVisible();
      await expect(row(page, SECOND).getByText("Inactiva")).toBeVisible();

      await pressOn(
        row(page, SECOND).getByRole("button", { name: /^Activar/ }),
      );
      await expect(page.getByText("Plantilla activada.")).toBeVisible();
      await expect(
        row(page, SECOND).getByText("Activa", { exact: true }),
      ).toBeVisible();
    });
  });
}
