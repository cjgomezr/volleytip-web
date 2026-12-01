/**
 * Clasificar desde la lista de borradores del panel (#156), contra la base:
 * guardar con teclado, con y sin JavaScript, dónde queda el foco, el envío sin
 * conexión y programar. La accesibilidad de la lista con sus controles va en
 * admin-tips.spec.ts, las capturas en ui.spec.ts y publicar, que cambia el
 * sitio, en admin-tips-writes.spec.ts.
 */
import { randomUUID } from "node:crypto";

import { connectToLocalDatabase, type Database } from "../src/testing/database";
import { FAKE_BUNNY_VIDEOS } from "../src/testing/fake-bunny-stream.server";
import {
  createTipRows,
  daysFromNow,
  type SeededTip,
  type TipRows,
} from "../src/testing/tip-rows";
import { waitForSettledPage } from "./support/page-ready";
import { expect, test } from "./support/panel-session";

const PREFIX = "prueba-clasificar-lista";
const PHONE = { width: 360, height: 800 };

let database: Database;
let tips: TipRows;

test.beforeAll(() => {
  database = connectToLocalDatabase();
  tips = createTipRows(database, PREFIX);
});

test.afterEach(async () => {
  await tips.removeAll();
});

test.afterAll(async () => {
  await database.end();
});

// `removeAll` borra los tips de todo el archivo: una prueba a la vez.
test.describe.configure({ mode: "serial" });

interface Drafts {
  readonly mark: string;
  readonly first: SeededTip;
  readonly second: SeededTip;
  readonly titles: readonly [string, string];
  /** La lista que solo muestra los borradores de la prueba. */
  readonly listPath: string;
}

function seedDraft(title: string): Promise<SeededTip> {
  return tips.insert({
    status: "draft",
    publishedAt: null,
    fundamental: null,
    level: null,
    translations: { es: { title } },
  });
}

async function seedDrafts(): Promise<Drafts> {
  const mark = randomUUID().slice(0, 8);
  const titles = [`Uno ${mark}`, `Dos ${mark}`] as const;
  return {
    mark,
    first: await seedDraft(titles[0]),
    second: await seedDraft(titles[1]),
    titles,
    listPath: `/admin/tips?buscar=${mark}&estado=draft`,
  };
}

async function readClassification(id: string): Promise<unknown> {
  const [row] = await database`
    select status, fundamental, level from public.tips where id = ${id}
  `;
  return { ...row };
}

for (const javaScriptEnabled of [true, false]) {
  const how = javaScriptEnabled ? "con" : "sin";

  test.describe(`clasificar desde la lista ${how} JavaScript`, () => {
    test.use({ javaScriptEnabled, viewport: PHONE });

    test("guarda una fila con el teclado y sigue en la lista filtrada", async ({
      page,
      signInToPanel,
    }) => {
      const { mark, first, second, titles, listPath } = await seedDrafts();
      await signInToPanel({ role: "admin" });
      await page.goto(listPath);
      if (javaScriptEnabled) await waitForSettledPage(page);
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      const row = page.locator(`#tip-${first.id}`);
      const save = row.getByRole("button", { name: `Guardar: ${titles[0]}` });
      await expect(row.getByText("Para publicar falta")).toBeVisible();

      await row.getByLabel("Fundamento").selectOption("reception");
      await row.getByLabel("Nivel").selectOption("advanced");
      await save.focus();
      await page.keyboard.press("Enter");

      await expect(
        row.getByRole("status").getByText("Cambios guardados."),
      ).toBeVisible();
      await expect(
        row.getByRole("button", { name: `Publicar: ${titles[0]}` }),
      ).toBeVisible();
      const address = new URL(page.url());
      expect(address.searchParams.get("estado")).toBe("draft");
      expect(address.searchParams.get("buscar")).toBe(mark);
      if (javaScriptEnabled) {
        await expect(page).toHaveURL(listPath);
        await expect(save).toBeFocused();
      }
      await expect(row.getByLabel("Fundamento")).toHaveValue("reception");
      await expect(row.getByLabel("Nivel")).toHaveValue("advanced");
      expect(await readClassification(first.id)).toEqual({
        status: "draft",
        fundamental: "reception",
        level: "advanced",
      });
      expect(await readClassification(second.id)).toEqual({
        status: "draft",
        fundamental: null,
        level: null,
      });
    });
  });
}

test.describe("clasificar desde la lista: sin conexión", () => {
  test.use({ viewport: PHONE });

  test("guardar avisa en la fila y conserva lo elegido", async ({
    page,
    context,
    signInToPanel,
  }) => {
    const { first, titles, listPath } = await seedDrafts();
    await signInToPanel({ role: "admin" });
    await page.goto(listPath);
    await waitForSettledPage(page);
    // El código de las rutas de los botones se trae por adelantado.
    await page.waitForLoadState("networkidle");
    const row = page.locator(`#tip-${first.id}`);
    await row.getByLabel("Fundamento").selectOption("defense");
    await row.getByLabel("Nivel").selectOption("intermediate");
    await context.setOffline(true);

    await row.getByRole("button", { name: `Guardar: ${titles[0]}` }).click();

    await expect(row.getByRole("alert")).toContainText("No se pudo enviar");
    await expect(row.getByLabel("Fundamento")).toHaveValue("defense");
    await expect(row.getByLabel("Nivel")).toHaveValue("intermediate");
    await expect(page).toHaveURL(listPath);
  });
});

test.describe("clasificar desde la lista: la fila que sale", () => {
  test.use({ viewport: PHONE });

  test("programar la anuncia y pasa el foco a la fila siguiente", async ({
    page,
    signInToPanel,
  }) => {
    const { mark, titles, listPath } = await seedDrafts();
    const video = FAKE_BUNNY_VIDEOS.find(({ status }) => status === "ready");
    if (video === undefined) throw new Error("No hay un video listo");
    // Con fecha futura se programa: no aparece en el sitio, que otras pruebas
    // cuentan.
    const ready = await tips.insert({
      status: "draft",
      publishedAt: daysFromNow(30),
      bunnyVideoId: video.id,
      translations: { es: { title: `Listo ${mark}` } },
    });
    await signInToPanel({ role: "admin" });
    await page.goto(listPath);
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: `Publicar: Listo ${mark}` }).click();

    await expect(page.locator(`#tip-${ready.id}`)).toHaveCount(0);
    await expect(
      page.getByRole("status").getByText(`Tip programado: Listo ${mark}.`),
    ).toBeVisible();
    await expect(
      page
        .getByRole("link", { name: new RegExp(titles.join("|")) })
        .and(page.locator(":focus")),
    ).toHaveCount(1);
    await expect(page).toHaveURL(listPath);
  });
});
