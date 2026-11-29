/**
 * Publicar, programar, retirar y destacar un tip desde el panel y verlo en el
 * sitio (FR-060, #154), con y sin JavaScript, con el Bunny simulado.
 *
 * Publica tips en el listado que `tips-page.spec.ts` cuenta: por eso tiene su
 * propio proyecto en `playwright.config.ts`, que corre cuando las otras ya
 * terminaron. Para correr solo estas:
 * `npx playwright test --project=tips-que-escriben --no-deps`.
 */
import { randomUUID } from "node:crypto";

import { FAKE_BUNNY_VIDEOS } from "../src/testing/fake-bunny-stream.server";
import { connectToLocalDatabase, type Database } from "../src/testing/database";
import { createTipRows, type TipRows } from "../src/testing/tip-rows";
import { waitForSettledPage } from "./support/page-ready";
import { expect, test } from "./support/panel-session";

const PREFIX = "prueba-editor-escribe";
const FUTURE = "2099-03-01T10:00";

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

// Las pruebas comparten el video simulado, que solo puede ser de un tip.
test.describe.configure({ mode: "serial" });

function readyVideoId(): string {
  const video = FAKE_BUNNY_VIDEOS.find(({ status }) => status === "ready");
  if (video === undefined) throw new Error("No hay un video listo");
  return video.id;
}

for (const javaScriptEnabled of [true, false]) {
  const how = javaScriptEnabled ? "con" : "sin";

  test.describe(`editor de tips ${how} JavaScript`, () => {
    test.use({ javaScriptEnabled });

    test("rechaza lo que falta, publica, retira y vuelve a publicar", async ({
      page,
      signInToPanel,
    }) => {
      const title = `Saque ${randomUUID().slice(0, 8)}`;
      const tip = await tips.insert({
        status: "draft",
        publishedAt: null,
        fundamental: null,
        level: null,
        bunnyVideoId: null,
        translations: { es: { title } },
      });
      const editor = `/admin/tips/${tip.id}`;
      const publish = page.getByRole("button", {
        name: "Publicar",
        exact: true,
      });
      const notice = (text: string) =>
        page.getByRole("status").getByText(text);
      async function open(path: string): Promise<void> {
        await page.goto(path);
        if (javaScriptEnabled) await waitForSettledPage(page);
        if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      }
      async function expectOnSite(isVisible: boolean): Promise<void> {
        await page.goto(`/tips?buscar=${encodeURIComponent(title)}`);
        const found = page.getByRole("main").getByText(title);
        if (isVisible) await expect(found.first()).toBeVisible();
        else await expect(found).toHaveCount(0);
      }

      await signInToPanel({ role: "admin" });
      await open(editor);
      await publish.click();

      await expect(
        page.getByText("Para publicar elige un fundamento."),
      ).toBeVisible();
      await expect(
        page.getByText("Para publicar elige un nivel."),
      ).toBeVisible();
      await expect(
        page.getByText("Para publicar hace falta un video."),
      ).toBeVisible();
      await expectOnSite(false);

      await database`
        update public.tips set bunny_video_id = ${readyVideoId()}
        where id = ${tip.id}
      `;
      await open(editor);
      await page.getByLabel("Fundamento").selectOption("serve");
      await page.getByLabel("Nivel").selectOption("basic");
      await publish.click();

      await expect(notice("Tip publicado.")).toBeVisible();
      await expectOnSite(true);

      await open(editor);
      await expect(page.getByLabel("Dirección del tip")).not.toBeEditable();
      await page.getByRole("button", { name: "Retirar" }).click();
      await expect(notice("Tip retirado.")).toBeVisible();
      await expectOnSite(false);

      await open(editor);
      await publish.click();
      await expect(notice("Tip publicado.")).toBeVisible();
      await expectOnSite(true);

      const entries = await database<{ action: string }[]>`
        select action from public.audit_log
        where entity_id = ${tip.id} order by created_at, id
      `;
      expect(entries.map(({ action }) => action)).toEqual([
        "tip.publish",
        "tip.retire",
        "tip.publish",
      ]);
    });

    test("programa un tip y el destacado pasa de uno a otro", async ({
      page,
      signInToPanel,
    }) => {
      const mark = randomUUID().slice(0, 8);
      const featured = await tips.insert({ isFeatured: true });
      const tip = await tips.insert({
        status: "draft",
        publishedAt: null,
        bunnyVideoId: readyVideoId(),
        translations: { es: { title: `Programado ${mark}` } },
      });
      await signInToPanel({ role: "admin" });
      await page.goto(`/admin/tips/${tip.id}`);
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");

      await page.getByLabel("Fecha de publicación").fill(FUTURE);
      await page.getByRole("button", { name: "Publicar", exact: true }).click();

      await expect(
        page.getByRole("status").getByText("Tip programado."),
      ).toBeVisible();
      await expect(page.locator('[data-tip-state="scheduled"]')).toBeVisible();

      await page.getByRole("button", { name: "Destacar este tip" }).click();

      await expect(page.getByText(/^★?Es el tip destacado/)).toBeVisible();
      const rows = await database<{ id: string; is_featured: boolean }[]>`
        select id, is_featured from public.tips
        where id in ${database([featured.id, tip.id])}
      `;
      expect(rows.filter((row) => row.is_featured)).toEqual([
        { id: tip.id, is_featured: true },
      ]);

      await page.goto(`/admin/tips?buscar=${mark}`);
      await expect(page.locator('[data-tip-state="scheduled"]')).toBeVisible();
      await page.goto(`/tips?buscar=${mark}`);
      await expect(
        page.getByRole("main").getByText(`Programado ${mark}`),
      ).toHaveCount(0);
    });
  });
}
