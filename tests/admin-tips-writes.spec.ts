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
      const notice = (text: string) => page.getByRole("status").getByText(text);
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

// El importador crea tips con los videos del Bunny simulado: van aquí, en
// serie, porque un video solo puede ser de un tip.
async function removeImportedTips(): Promise<void> {
  const videoIds = FAKE_BUNNY_VIDEOS.map(({ id }) => id);
  await database`
    delete from public.tips where bunny_video_id in ${database(videoIds)}
  `;
}

// Publicar desde la lista de borradores (#156).
for (const javaScriptEnabled of [true, false]) {
  const how = javaScriptEnabled ? "con" : "sin";

  test.describe(`publicar desde la lista ${how} JavaScript`, () => {
    test.use({ javaScriptEnabled });

    test("clasifica, publica y vuelve a la lista con sus filtros", async ({
      page,
      signInToPanel,
    }) => {
      const mark = randomUUID().slice(0, 8);
      const title = `Desde la lista ${mark}`;
      const tip = await tips.insert({
        status: "draft",
        publishedAt: null,
        fundamental: null,
        level: null,
        bunnyVideoId: readyVideoId(),
        translations: { es: { title } },
      });
      const row = page.locator(`#tip-${tip.id}`);
      async function settle(): Promise<void> {
        if (!javaScriptEnabled) return;
        await waitForSettledPage(page);
        await page.waitForLoadState("networkidle");
      }
      await signInToPanel({ role: "admin" });
      await page.goto(`/admin/tips?buscar=${mark}&estado=draft`);
      await settle();
      await row.getByLabel("Fundamento").selectOption("serve");
      await row.getByLabel("Nivel").selectOption("basic");
      await row.getByRole("button", { name: `Guardar: ${title}` }).click();
      const publish = row.getByRole("button", { name: `Publicar: ${title}` });
      await expect(publish).toBeVisible();
      await settle();

      await publish.click();

      const notice = page
        .getByRole("status")
        .filter({ hasText: `Tip publicado: ${title}.` });
      await expect(notice).toBeVisible();
      // La fila ya no está; sin JavaScript su ancla queda en el aviso.
      await expect(row.getByRole("combobox")).toHaveCount(0);
      await expect(notice.getByText(title)).toBeInViewport({ ratio: 1 });
      const address = new URL(page.url());
      expect(address.searchParams.get("estado")).toBe("draft");
      expect(address.searchParams.get("buscar")).toBe(mark);
      // No quedan filas: el foco va al aviso.
      if (javaScriptEnabled) await expect(notice).toBeFocused();
      const entries = await database<{ action: string }[]>`
        select action from public.audit_log
        where entity_id = ${tip.id} order by created_at, id
      `;
      expect(entries.map(({ action }) => action)).toEqual([
        "tip.update",
        "tip.publish",
      ]);
      await page.goto(`/tips?buscar=${mark}`);
      await expect(
        page.getByRole("main").getByText(title).first(),
      ).toBeVisible();
    });
  });
}

for (const javaScriptEnabled of [true, false]) {
  const how = javaScriptEnabled ? "con" : "sin";

  test.describe(`importar de Bunny ${how} JavaScript`, () => {
    test.use({ javaScriptEnabled });

    test.beforeEach(removeImportedTips);
    test.afterEach(removeImportedTips);

    test("rechaza el envío vacío, importa lo elegido y no lo vuelve a mostrar", async ({
      page,
      signInToPanel,
    }) => {
      const [first, second] = FAKE_BUNNY_VIDEOS;
      if (first === undefined || second === undefined) {
        throw new Error("Faltan videos de muestra");
      }
      const submit = page.getByRole("button", {
        name: "Importar elegidos",
      });
      const card = (title: string) =>
        page.getByRole("checkbox", { name: title });
      await signInToPanel({ role: "admin" });
      await page.goto("/admin/tips");
      if (javaScriptEnabled) await waitForSettledPage(page);
      await page
        .getByRole("main")
        .getByRole("link", { name: "Importar de Bunny" })
        .click();
      await expect(page).toHaveURL("/admin/tips/importar");
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      await expect(card("Colocación en suspensión")).toBeDisabled();
      await expect(card("Defensa en plancha")).toBeDisabled();

      await submit.click();

      await expect(page.getByText("Elige al menos un video.")).toBeVisible();

      await card(first.title).check();
      await card(second.title).check();
      await submit.click();

      await expect(
        page.getByText("Se crearon 2 tips en borrador."),
      ).toBeVisible();
      await expect(card(first.title)).toHaveCount(0);
      await expect(card(second.title)).toHaveCount(0);
      const imported = await database<
        { status: string; duration_seconds: number; title: string }[]
      >`
        select tip.status, tip.duration_seconds, spanish.title
        from public.tips as tip
        join public.tip_translations as spanish
          on spanish.tip_id = tip.id and spanish.locale = 'es'
        where tip.bunny_video_id in ${database([first.id, second.id])}
        order by spanish.title
      `;
      expect(imported).toEqual(
        [first, second].map(({ title, durationSeconds }) => ({
          status: "draft",
          duration_seconds: durationSeconds,
          title,
        })),
      );

      await page.getByRole("link", { name: "Ver los borradores" }).click();

      await expect(page).toHaveURL("/admin/tips?estado=draft");
      await expect(page.getByRole("link", { name: first.title })).toBeVisible();
    });

    test("Importar todos crea un borrador por cada video listo y dice cuántos quedaron fuera", async ({
      page,
      signInToPanel,
    }) => {
      const ready = FAKE_BUNNY_VIDEOS.filter(
        ({ status }) => status === "ready",
      );
      const unfinishedCount = FAKE_BUNNY_VIDEOS.length - ready.length;
      await signInToPanel({ role: "admin" });
      await page.goto("/admin/tips/importar");
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");

      await page
        .getByRole("button", {
          name: `Importar todos (${String(ready.length)})`,
        })
        .click();

      const result = page.getByRole("status").filter({
        hasText: `Se crearon ${String(ready.length)} tips en borrador.`,
      });
      await expect(result).toBeVisible();
      await expect(result).toContainText(
        `${String(unfinishedCount)} videos no se importaron`,
      );
      // Sin videos listos ya no hay nada que importar de un golpe.
      await expect(
        page.getByRole("button", { name: /^Importar todos/ }),
      ).toHaveCount(0);
      const imported = await database<{ bunny_video_id: string }[]>`
        select bunny_video_id from public.tips
        where bunny_video_id in ${database(FAKE_BUNNY_VIDEOS.map(({ id }) => id))}
        order by bunny_video_id
      `;
      expect(imported.map(({ bunny_video_id: id }) => id)).toEqual(
        ready.map(({ id }) => id).sort(),
      );
    });

    test("filtra, importa solo lo que coincide y conserva el filtro", async ({
      page,
      signInToPanel,
    }) => {
      const [first, second] = FAKE_BUNNY_VIDEOS;
      if (first === undefined || second === undefined) {
        throw new Error("Faltan videos de muestra");
      }
      const total = String(FAKE_BUNNY_VIDEOS.length);
      await signInToPanel({ role: "admin" });
      await page.goto("/admin/tips/importar");
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      await page.getByLabel("Buscar por título").fill("recepcion");
      await page.getByRole("button", { name: "Filtrar" }).click();
      await expect(page).toHaveURL(/buscar=recepcion/);
      await expect(
        page.getByText(`Videos que coinciden: 1 de ${total}`),
      ).toBeVisible();
      await expect(
        page.getByRole("checkbox", { name: second.title }),
      ).toHaveCount(0);

      await page.getByRole("button", { name: "Importar todos (1)" }).click();

      await expect(page.getByText("Se creó 1 tip en borrador.")).toBeVisible();
      await expect(
        page.getByText("Ningún video coincide con los filtros."),
      ).toBeVisible();
      expect(new URL(page.url()).searchParams.get("buscar")).toBe("recepcion");
      const imported = await database<{ bunny_video_id: string }[]>`
        select bunny_video_id from public.tips
        where bunny_video_id in ${database(FAKE_BUNNY_VIDEOS.map(({ id }) => id))}
      `;
      expect(imported.map(({ bunny_video_id: id }) => id)).toEqual([first.id]);
    });

    test("un video que otro admin importó mientras tanto no se duplica", async ({
      page,
      signInToPanel,
    }) => {
      const [first] = FAKE_BUNNY_VIDEOS;
      if (first === undefined) throw new Error("Faltan videos de muestra");
      await signInToPanel({ role: "admin" });
      await page.goto("/admin/tips/importar");
      if (javaScriptEnabled) await page.waitForLoadState("networkidle");
      await page.getByRole("checkbox", { name: first.title }).check();
      await tips.insert({ bunnyVideoId: first.id, status: "draft" });

      await page.getByRole("button", { name: "Importar elegidos" }).click();

      await expect(page.getByText("No se creó ningún tip.")).toBeVisible();
      await expect(page.getByText("Ya estaban importados:")).toBeVisible();
      await expect(page.getByRole("status").getByRole("listitem")).toHaveText(
        first.title,
      );
      const [{ count }] = await database<[{ count: string }]>`
        select count(*) from public.tips where bunny_video_id = ${first.id}
      `;
      expect(Number(count)).toBe(1);
    });
  });
}

test.describe("importar de Bunny: sin conexión", () => {
  test.afterEach(removeImportedTips);

  test("el envío avisa y conserva lo elegido", async ({
    page,
    context,
    signInToPanel,
  }) => {
    const [first] = FAKE_BUNNY_VIDEOS;
    if (first === undefined) throw new Error("Faltan videos de muestra");
    await removeImportedTips();
    await signInToPanel({ role: "admin" });
    await page.goto("/admin/tips/importar");
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
    const checkbox = page.getByRole("checkbox", { name: first.title });
    await checkbox.check();
    await context.setOffline(true);

    await page.getByRole("button", { name: "Importar elegidos" }).click();

    await expect(page.getByRole("alert")).toContainText("No se pudo enviar");
    await expect(checkbox).toBeChecked();
  });
});
