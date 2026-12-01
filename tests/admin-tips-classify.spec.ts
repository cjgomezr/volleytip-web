/**
 * Clasificar desde la lista de borradores del panel (#156), contra la base:
 * guardar con teclado, con y sin JavaScript, dónde queda el foco, el envío sin
 * conexión y programar. La accesibilidad de la lista con sus controles va en
 * admin-tips.spec.ts, las capturas en ui.spec.ts y publicar, que cambia el
 * sitio, en admin-tips-writes.spec.ts.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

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

test.describe("clasificar desde la lista: respuestas que sacan o cambian filas", () => {
  test.use({ viewport: PHONE });

  async function openList(page: Page, path: string): Promise<void> {
    await page.goto(path);
    await waitForSettledPage(page);
    await page.waitForLoadState("networkidle");
  }

  /** Detiene la primera petición que cumpla y devuelve cómo soltarla. */
  async function holdOnce(
    page: Page,
    matches: (url: URL, method: string) => boolean,
  ): Promise<() => void> {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let isTaken = false;
    await page.route(
      (url) => url.pathname.startsWith("/admin/tips"),
      async (route) => {
        const request = route.request();
        if (isTaken || !matches(new URL(request.url()), request.method())) {
          await route.continue();
          return;
        }
        isTaken = true;
        // El servidor ya hizo el cambio: lo que tarda es la respuesta.
        const response = await route.fetch();
        await held;
        await route.fulfill({ response });
      },
    );
    return release;
  }

  for (const javaScriptEnabled of [true, false]) {
    const how = javaScriptEnabled ? "con" : "sin";

    test.describe(`${how} JavaScript`, () => {
      test.use({ javaScriptEnabled });

      test("una fila guardada que deja de cumplir el filtro se anuncia", async ({
        page,
        signInToPanel,
      }) => {
        const mark = randomUUID().slice(0, 8);
        const title = `Filtrado ${mark}`;
        const tip = await tips.insert({
          status: "draft",
          publishedAt: null,
          fundamental: "serve",
          translations: { es: { title } },
        });
        await signInToPanel({ role: "admin" });
        await page.goto(
          `/admin/tips?buscar=${mark}&estado=draft&fundamento=serve`,
        );
        if (javaScriptEnabled) await waitForSettledPage(page);
        if (javaScriptEnabled) await page.waitForLoadState("networkidle");
        const row = page.locator(`#tip-${tip.id}`);
        await row.getByLabel("Fundamento").selectOption("block");

        await row.getByRole("button", { name: `Guardar: ${title}` }).click();

        const notice = page.getByRole("status").filter({
          hasText: `Cambios guardados: ${title}. Ya no está en esta lista.`,
        });
        await expect(notice).toBeVisible();
        if (javaScriptEnabled) {
          await expect(row).toHaveCount(0);
          await expect(notice).toBeFocused();
        } else {
          // Sin JavaScript nada se anuncia solo: la página tiene que abrir
          // donde se ve, por encima de la barra inferior.
          await expect(notice.getByText(title)).toBeInViewport({ ratio: 1 });
          await expect(row.getByRole("combobox")).toHaveCount(0);
        }
      });
    });
  }

  test("pulsar Publicar mientras guarda no dice que está publicando", async ({
    page,
    signInToPanel,
  }) => {
    const mark = randomUUID().slice(0, 8);
    const title = `Doble ${mark}`;
    const tip = await tips.insert({
      status: "draft",
      publishedAt: null,
      translations: { es: { title } },
    });
    await signInToPanel({ role: "admin" });
    await openList(page, `/admin/tips?buscar=${mark}&estado=draft`);
    const release = await holdOnce(page, (_url, method) => method === "POST");
    const save = page.getByRole("button", { name: `Guardar: ${title}` });
    const publish = page.getByRole("button", { name: `Publicar: ${title}` });
    await save.click();
    await expect(save).toHaveAttribute("aria-busy", "true");

    await publish.click();

    await expect(publish).not.toHaveAttribute("aria-busy", "true");
    await expect(save).toHaveAttribute("aria-busy", "true");
    release();
    await expect(save).toBeFocused();
    expect(await readClassification(tip.id)).toMatchObject({
      status: "draft",
    });
  });

  test("dos filas a la vez: cada una que sale se anuncia", async ({
    page,
    signInToPanel,
  }) => {
    const mark = randomUUID().slice(0, 8);
    const video = FAKE_BUNNY_VIDEOS.find(({ status }) => status === "ready");
    if (video === undefined) throw new Error("No hay un video listo");
    const ready = await tips.insert({
      status: "draft",
      publishedAt: daysFromNow(30),
      bunnyVideoId: video.id,
      translations: { es: { title: `Primero ${mark}` } },
    });
    const other = await seedDraft(`Segundo ${mark}`);
    await signInToPanel({ role: "admin" });
    await openList(page, `/admin/tips?buscar=${mark}&estado=draft`);
    // La respuesta de publicar tarda: la lista que pide el otro guardado ya
    // no trae la fila.
    const release = await holdOnce(page, (url) =>
      url.pathname.includes("publicar-desde-lista"),
    );
    await page
      .getByRole("button", { name: `Publicar: Primero ${mark}` })
      .click();
    await expect
      .poll(async () => await readClassification(ready.id))
      .toMatchObject({ status: "published" });
    const row = page.locator(`#tip-${other.id}`);
    await row.getByLabel("Nivel").selectOption("basic");
    await row.getByRole("button", { name: `Guardar: Segundo ${mark}` }).click();
    await expect(row.getByText("Cambios guardados.")).toBeVisible();
    await expect(page.locator(`#tip-${ready.id}`)).toHaveCount(0);

    release();

    await expect(
      page.getByRole("status").getByText(`Tip programado: Primero ${mark}.`),
    ).toBeVisible();
  });

  test("una fila cuya respuesta se perdió se anuncia al salir", async ({
    page,
    signInToPanel,
  }) => {
    const { first, second, titles, listPath } = await seedDrafts();
    await signInToPanel({ role: "admin" });
    await openList(page, listPath);
    // El envío llega, el tip sale de los borradores y la respuesta se pierde.
    await page.route(
      (url) => url.pathname.includes(`${first.id}/clasificar`),
      async (route) => {
        await route.fetch();
        await database`
          update public.tips set status = 'retired' where id = ${first.id}
        `;
        await route.abort();
      },
    );
    const lost = page.locator(`#tip-${first.id}`);
    await lost.getByRole("button", { name: `Guardar: ${titles[0]}` }).click();
    await expect(lost.getByRole("alert")).toContainText("No se pudo enviar");

    await page
      .locator(`#tip-${second.id}`)
      .getByRole("button", { name: `Guardar: ${titles[1]}` })
      .click();

    await expect(lost).toHaveCount(0);
    await expect(
      page
        .getByRole("status")
        .getByText(`${titles[0]} ya no está en esta lista.`),
    ).toBeVisible();
  });

  test("lo elegido mientras guarda no se pierde", async ({
    page,
    signInToPanel,
  }) => {
    const { first, titles, listPath } = await seedDrafts();
    await signInToPanel({ role: "admin" });
    await openList(page, listPath);
    const release = await holdOnce(page, (_url, method) => method === "POST");
    const row = page.locator(`#tip-${first.id}`);
    await row.getByLabel("Nivel").selectOption("intermediate");
    await row.getByRole("button", { name: `Guardar: ${titles[0]}` }).click();
    await row.getByLabel("Nivel").selectOption("advanced");

    release();

    await expect(row.getByText("Cambios guardados.")).toBeVisible();
    await expect(row.getByLabel("Nivel")).toHaveValue("advanced");
  });

  test("los selectores siguen lo que otra persona guardó", async ({
    page,
    signInToPanel,
  }) => {
    const { first, second, titles, listPath } = await seedDrafts();
    await signInToPanel({ role: "admin" });
    await openList(page, listPath);
    await database`
      update public.tips set fundamental = 'block', level = 'basic'
      where id = ${second.id}
    `;

    await page
      .locator(`#tip-${first.id}`)
      .getByRole("button", { name: `Guardar: ${titles[0]}` })
      .click();

    const changed = page.locator(`#tip-${second.id}`);
    await expect(changed.getByLabel("Fundamento")).toHaveValue("block");
    await expect(changed.getByLabel("Nivel")).toHaveValue("basic");
  });
});
