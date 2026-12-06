/**
 * La bandeja de mensajes (#125). Los estados se prueban en la página de
 * muestra (/dev/mensajes), que no usa la base; filtrar, abrir y cambiar el
 * estado, en el panel real contra la base local. Las capturas viven en
 * `ui.spec.ts`.
 */
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { waitForSettledPage } from "./support/page-ready";
import { readLocalSupabaseStatusOnce } from "./support/local-supabase-status-once";
import { insertMessages, removeMessages } from "./support/message-rows";
import { expect, test as panelTest } from "./support/panel-session";

const MIN_TOUCH_TARGET = 44;
const MISSING_ID = "a1b2c3d4-0000-4000-8000-000000000000";
const HOSTILE_BODY =
  '<img src="x" onerror="window.hacked=true"> Hola\nhttps://sitio-ajeno.test/clic';
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const LANGUAGES = [
  {
    code: "es",
    sample: "/dev/mensajes",
    clear: "Quitar filtros",
    empty: "Todavía no hay mensajes.",
    noResults: "Ningún mensaje coincide con los filtros.",
    filter: "Filtrar",
  },
  {
    code: "en",
    sample: "/en/dev/mensajes",
    clear: "Clear filters",
    empty: "There are no messages yet.",
    noResults: "No message matches the filters.",
    filter: "Filter",
  },
] as const;
const STATES = [
  "lista",
  "vacia",
  "sin-resultados",
  "detalle-pedido",
  "detalle-marcas",
  "detalle-entregada",
  "detalle-no-enviada",
  "detalle-errores",
  "detalle-archivado",
  "detalle-adjuntos",
  "detalle-error-tipo",
  "detalle-error-tamano",
] as const;

interface Inbox {
  /** Distingue los mensajes de esta prueba: se busca por él. */
  readonly domain: string;
  /** El id del mensaje de Laura, el de un pedido. */
  readonly orderId: string;
}

const test = panelTest.extend<{ inbox: Inbox }>({
  // eslint-disable-next-line no-empty-pattern
  inbox: async ({}, use) => {
    const status = readLocalSupabaseStatusOnce();
    const domain = `bandeja-${randomUUID().slice(0, 8)}.test`;
    try {
      const [orderId = ""] = await insertMessages(status, [
        {
          name: "Laura Prueba",
          email: `laura@${domain}`,
          reason: "order",
          body: HOSTILE_BODY,
        },
        {
          name: "Marca Prueba",
          email: `marca@${domain}`,
          reason: "brands",
          body: "Hola",
        },
      ]);
      await use({ domain, orderId });
    } finally {
      await removeMessages(status, domain);
    }
  },
});

async function expectAccessibleWithoutOverflow(page: Page): Promise<void> {
  const overflows = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflows).toBe(false);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

/** Ningún texto de la bandeja se sale de la caja que lo contiene. */
async function expectNoOverflowingText(page: Page): Promise<void> {
  const overflowing = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "main :is(a, button, h1, h2, p, span, time, td, th, dt, dd)",
      ),
    ]
      .filter(
        (element) =>
          element.checkVisibility() &&
          !element.closest(".sr-only, thead") &&
          // El resumen de un mensaje se corta a propósito en dos líneas.
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth + 1,
      )
      .map((element) => element.textContent),
  );
  expect(overflowing).toEqual([]);
}

async function expectTouchHeight(controls: Locator): Promise<void> {
  const all = await controls.all();
  expect(all.length).toBeGreaterThan(0);
  for (const control of all) {
    const box = await control.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  }
}

/** Activa un control solo con el teclado. */
async function pressOn(control: Locator, key = "Enter"): Promise<void> {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press(key);
}

/** Qué mensaje abre un toque en el borde derecho e inferior de cada fila,
 * lejos de su nombre. */
async function readRowTargets(page: Page): Promise<(string | null)[]> {
  const rows = page.locator("[data-message-row]");
  await expect(rows).toHaveCount(4);
  const targets: (string | null)[] = [];
  for (const row of await rows.all()) {
    await row.scrollIntoViewIfNeeded();
    targets.push(
      await row.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.right - 24, box.bottom - 4);
        const href = hit?.closest("a")?.getAttribute("href") ?? "";
        return new URLSearchParams(href.split("?")[1]).get("fila");
      }),
    );
  }
  return targets;
}

for (const language of LANGUAGES) {
  for (const viewport of VIEWPORTS) {
    test.describe(`bandeja ${language.code} @ ${viewport.width}`, () => {
      test.use({ viewport });

      for (const state of STATES) {
        test(`${state}: axe, sin desborde ni texto fuera de su caja`, async ({
          page,
        }) => {
          await page.goto(`${language.sample}?estado=${state}`);
          // El selector de plantillas se ve al hidratar.
          await waitForSettledPage(page);

          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoOverflowingText(page);
          // Con la ventana del alto de la página: la barra inferior, fija,
          // taparía a medias lo que quede a su altura y axe lo mediría así.
          const height = await page.evaluate(
            () => document.documentElement.scrollHeight,
          );
          await page.setViewportSize({ width: viewport.width, height });
          await expectAccessibleWithoutOverflow(page);
          // El enlace de una fila la cubre entera: se mide la fila.
          const controls = page
            .getByRole("main")
            .locator(
              "a:not([data-message-row] a), button, input:not([type=hidden]), select, [data-message-row]",
            );
          await expectTouchHeight(controls);
        });
      }

      test("vacía y sin resultados lo dicen", async ({ page }) => {
        await page.goto(`${language.sample}?estado=vacia`);
        await expect(page.getByText(language.empty)).toBeVisible();

        await page.goto(`${language.sample}?estado=sin-resultados`);
        await expect(page.getByText(language.noResults)).toBeVisible();
        await expect(
          page.getByRole("link", { name: language.clear }),
        ).toBeVisible();
      });

      test("la lista conserva sus filas y celdas como tabla", async ({
        page,
      }) => {
        await page.goto(`${language.sample}?estado=lista`);

        const table = page.getByRole("table");
        await expect(table.getByRole("row")).toHaveCount(5);
        await expect(table.getByRole("columnheader")).toHaveCount(4);
        await expect(table.getByRole("cell")).toHaveCount(16);
      });
    });
  }
}

test.describe("bandeja en computador", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("tocar cualquier parte de una fila abre el mensaje", async ({
    page,
  }) => {
    await page.goto("/dev/mensajes");
    await waitForSettledPage(page);

    await page
      .locator("[data-message-row] time")
      .first()
      .click({ force: true });

    await expect(page).toHaveURL("/dev/mensajes?estado=detalle-pedido&fila=1");
  });

  test("la zona de cada fila lleva a su mensaje y no sale de ella", async ({
    page,
  }) => {
    await page.goto("/dev/mensajes");
    await waitForSettledPage(page);

    expect(await readRowTargets(page)).toEqual(["1", "2", "3", "4"]);
    await page.getByLabel("Buscar por nombre o correo").click();
    await expect(page).toHaveURL("/dev/mensajes");
  });

  test("las columnas de cada fila caen bajo su encabezado", async ({
    page,
  }) => {
    await page.goto("/dev/mensajes");
    const readLefts = (selector: string): Promise<number[]> =>
      page
        .locator(selector)
        .evaluateAll((cells) =>
          cells.map((cell) => Math.round(cell.getBoundingClientRect().left)),
        );

    const headers = await readLefts("main thead th");

    expect(new Set(headers).size).toBe(4);
    for (const row of [1, 2, 3, 4]) {
      expect(await readLefts(`main tbody tr:nth-child(${row}) td`)).toEqual(
        headers,
      );
    }
  });

  test("nombre, motivo, fecha y estado se alinean", async ({ page }) => {
    await page.goto("/dev/mensajes");
    const row = page.locator("[data-message-row]").first();

    const centers = await row
      .locator("a, time, td span.rounded-pill")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const { top, height } = element.getBoundingClientRect();
          return top + height / 2;
        }),
      );

    expect(centers).toHaveLength(4);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(3);
  });
});

test.describe("bandeja en celular", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("tocar cualquier parte de una fila abre el mensaje", async ({
    page,
  }) => {
    await page.goto("/dev/mensajes");
    await waitForSettledPage(page);

    await page
      .locator("[data-message-row] time")
      .first()
      .click({ force: true });

    await expect(page).toHaveURL("/dev/mensajes?estado=detalle-pedido&fila=1");
    await page.goBack();
    expect(await readRowTargets(page)).toEqual(["1", "2", "3", "4"]);
  });

  test("el estado forma columna a la derecha y la fecha va debajo", async ({
    page,
  }) => {
    await page.goto("/dev/mensajes");
    await expect(page.locator("[data-message-row]")).toHaveCount(4);

    const rows = await page
      .locator("[data-message-row]")
      .evaluateAll((elements) =>
        elements.map((row) => {
          const status = row.querySelector("[data-message-status]");
          const date = row.querySelector("time");
          const statusBox = status?.getBoundingClientRect();
          const dateBox = date?.getBoundingClientRect();
          return {
            statusRight: Math.round(statusBox?.right ?? 0),
            isDateBelow: (dateBox?.top ?? 0) >= (statusBox?.bottom ?? 0),
          };
        }),
      );

    expect(new Set(rows.map(({ statusRight }) => statusRight)).size).toBe(1);
    expect(rows.every(({ isDateBelow }) => isDateBelow)).toBe(true);
  });

  test("Mensajes ocupa un lugar en la barra inferior con su número", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "admin" });

    await page.goto(`/admin/mensajes?q=${inbox.domain}`);

    const bar = page.getByRole("navigation", {
      name: "Secciones principales",
    });
    await expect(bar.getByRole("link")).toHaveText([
      /Resumen/,
      /Mensajes/,
      /Más/,
    ]);
    const messages = bar.getByRole("link", { name: /Mensajes/ });
    await expect(messages).toHaveAttribute("aria-current", "page");
    await expect(messages).toHaveAccessibleName(/\d+ pendientes?/);
    await expectNoOverflowingText(page);
    await expectAccessibleWithoutOverflow(page);
  });
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`bandeja real ${javaScriptEnabled ? "con" : "sin"} JavaScript`, () => {
    test.use({ javaScriptEnabled });

    test("filtra con el teclado y conserva los filtros al recargar", async ({
      page,
      signInToPanel,
      inbox,
    }) => {
      await signInToPanel({ role: "admin" });
      await page.goto("/admin/mensajes");
      const search = page.getByLabel("Buscar por nombre o correo");
      const reason = page.getByLabel("Motivo");
      const status = page.getByLabel("Estado");
      // Sin hidratar, el envío es del navegador; con JavaScript, esperar.
      await page.waitForLoadState("networkidle");

      await search.focus();
      await page.keyboard.type(inbox.domain);
      await reason.focus();
      await page.keyboard.press("ArrowDown");
      await status.focus();
      await page.keyboard.press("ArrowDown");
      await pressOn(page.getByRole("button", { name: "Filtrar" }));

      await expect(page).toHaveURL(
        `/admin/mensajes?q=${inbox.domain}&motivo=order&estado=new`,
      );
      const rows = page.locator("[data-message-row]");
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText("Laura Prueba");

      await page.reload();

      await expect(search).toHaveValue(inbox.domain);
      await expect(reason).toHaveValue("order");
      await expect(status).toHaveValue("new");
      await expect(rows).toHaveCount(1);

      await page.waitForLoadState("networkidle");
      await pressOn(page.getByRole("link", { name: "Quitar filtros" }));

      await expect(page).toHaveURL("/admin/mensajes");
      await expect(search).toHaveValue("");
      await expect(reason).toHaveValue("");
      await expect(status).toHaveValue("");
    });

    test("abre un mensaje, lo responde, lo archiva y lo reabre con el teclado", async ({
      page,
      signInToPanel,
      inbox,
    }) => {
      await signInToPanel({ role: "admin", fullName: "Andrés Gómez" });
      await page.goto(`/admin/mensajes?q=${inbox.domain}`);
      await page.waitForLoadState("networkidle");
      const state = page.locator("main [data-message-status]");
      const action = (name: string): Locator =>
        page.getByRole("button", { name, exact: true });

      await pressOn(page.getByRole("link", { name: "Laura Prueba" }));

      await expect(page).toHaveURL(`/admin/mensajes/${inbox.orderId}`);
      // La lista sigue pintada hasta que llega el detalle.
      await expect(
        page.getByRole("heading", { level: 1, name: "Laura Prueba" }),
      ).toBeVisible();
      await expect(state).toHaveText("Nuevo");
      await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: "Escribir por WhatsApp" }),
      ).toHaveCount(0);

      await pressOn(action("Marcar respondido"));

      await expect(page).toHaveURL(
        `/admin/mensajes/${inbox.orderId}?saved=answered`,
      );
      await expect(state).toHaveText("Respondido");
      await expect(page.getByText("Respondido por Andrés Gómez")).toBeVisible();
      if (javaScriptEnabled) {
        await expect(
          page.getByText("El mensaje quedó marcado como respondido."),
        ).toBeFocused();
      }

      await pressOn(action("Archivar"));
      await expect(state).toHaveText("Archivado");

      await pressOn(action("Reabrir"));
      await expect(state).toHaveText("Respondido");
    });
  });
}

const PDF = Buffer.from("%PDF-1.7\n%%EOF\n");

function file(
  name: string,
  buffer: Buffer = PDF,
): { name: string; mimeType: string; buffer: Buffer } {
  return { name, mimeType: "application/pdf", buffer };
}

for (const viewport of VIEWPORTS) {
  test.describe(`archivos elegidos @ ${viewport.width}`, () => {
    test.use({ viewport });

    test("se ven, se anuncian, se quitan con el teclado y pasan axe", async ({
      page,
    }) => {
      await page.goto("/dev/mensajes?estado=detalle-pedido");
      await waitForSettledPage(page);
      const field = page.getByLabel("Archivos adjuntos");
      const chosen = page.locator("[data-chosen-files] li");

      await field.setInputFiles([
        file("a.pdf"),
        file(`${"nombre-muy-largo-".repeat(12)}.pdf`),
      ]);

      await expect(chosen).toHaveCount(2);
      const status = page.locator('[id$="-status"][role="status"]');
      await expect(status).toContainText("Archivos elegidos: 2");
      await expectNoOverflowingText(page);
      const height = await page.evaluate(
        () => document.documentElement.scrollHeight,
      );
      await page.setViewportSize({ width: viewport.width, height });
      await expectAccessibleWithoutOverflow(page);
      await expectTouchHeight(chosen.getByRole("button"));

      await pressOn(page.getByRole("button", { name: "Quitar a.pdf" }));

      await expect(chosen).toHaveCount(1);
      await expect(field).toBeFocused();
      await expect(status).toContainText("Archivos elegidos: 1");
      expect(
        await field.evaluate((input: HTMLInputElement) => input.files?.length),
      ).toBe(1);

      await pressOn(chosen.getByRole("button"));

      await expect(status).toHaveText("No hay archivos elegidos.");
    });

    test("un archivo de otro tipo se dice y no deja enviar", async ({
      page,
    }) => {
      await page.goto("/dev/mensajes?estado=detalle-pedido");
      await waitForSettledPage(page);
      await page.getByLabel("Texto").fill("Va el archivo.");

      await page.getByLabel("Archivos adjuntos").setInputFiles({
        ...file("a.docx"),
        mimeType: "application/msword",
      });
      await page.getByRole("button", { name: "Enviar respuesta" }).click();

      await expect(
        page.getByText("a.docx no es un archivo PDF, JPG, PNG ni WebP."),
      ).toBeVisible();
      await expect(page).toHaveURL("/dev/mensajes?estado=detalle-pedido");
      await expect(page.getByLabel("Texto")).toHaveValue("Va el archivo.");
      await expectAccessibleWithoutOverflow(page);
    });
  });
}

test.describe("bandeja real", () => {
  test("si el envío no llega, conserva el texto y pide elegir los archivos", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "admin" });
    await page.goto(`/admin/mensajes/${inbox.orderId}`);
    await page.waitForLoadState("networkidle");
    await page.route("**/respuesta*", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    const body = page.getByLabel("Texto");
    const send = page.getByRole("button", { name: "Enviar respuesta" });
    const lost = page.getByText(/Los archivos no se enviaron/);
    await body.fill("Va el PDF.");

    for (const attempt of ["primero", "segundo"]) {
      await page
        .getByLabel("Archivos adjuntos")
        .setInputFiles(file(`${attempt}.pdf`));
      await send.click();

      await expect(lost).toBeVisible();
      await expect(page.locator("[data-chosen-files]")).toHaveCount(0);
      await expect(body).toHaveValue("Va el PDF.");
    }
  });

  test("responde con un adjunto, lo lista y lo descarga", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "admin" });
    await page.goto(`/admin/mensajes/${inbox.orderId}`);
    await page.waitForLoadState("networkidle");
    const field = page.getByLabel("Archivos adjuntos");
    const send = page.getByRole("button", { name: "Enviar respuesta" });
    await page.getByLabel("Texto").fill("Va el PDF.");

    await field.setInputFiles(file("falso.pdf", Buffer.from("MZ no es")));
    await send.click();
    await expect(
      page.getByText("falso.pdf no es un archivo PDF, JPG, PNG ni WebP."),
    ).toBeVisible();
    await expect(page.getByLabel("Texto")).toHaveValue("Va el PDF.");

    await pressOn(page.getByRole("button", { name: "Quitar falso.pdf" }));
    // Pasa de 4 MB, el doble de lo que muchos servidores aceptan de fábrica.
    const big = Buffer.concat([PDF, Buffer.alloc(9 * 1024 * 1024)]);
    await field.setInputFiles(file("Guía del camp.pdf", big));
    await send.click();

    const link = page.getByRole("link", { name: /Guía del camp\.pdf/ });
    await expect(link).toContainText("9 MB");
    await expect(page.locator("[data-reply]")).toHaveAttribute(
      "data-reply",
      "sent",
    );
    await expect(page.locator("[data-chosen-files]")).toHaveCount(0);
    const downloading = page.waitForEvent("download");
    await link.click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe("Guia-del-camp.pdf");
  });

  test("elige una plantilla, confirma antes de reemplazar y envía una sola vez", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "admin", fullName: "Andrés Gómez" });
    await page.goto(`/admin/mensajes/${inbox.orderId}`);
    await page.waitForLoadState("networkidle");
    const subject = page.getByLabel("Asunto");
    const body = page.getByLabel("Texto");
    const template = page.getByLabel("Plantilla");
    await expect(subject).toHaveValue("Re: Un pedido");

    await body.fill("Algo ya escrito");
    page.once("dialog", (dialog) => void dialog.dismiss());
    await template.selectOption({ label: "Estado de un pedido" });
    await expect(body).toHaveValue("Algo ya escrito");

    page.once("dialog", (dialog) => void dialog.accept());
    await template.selectOption({ label: "Estado de un pedido" });
    await expect(subject).toHaveValue("Sobre tu pedido en VolleyTip");
    await expect(body).toHaveValue(/^Hola Laura Prueba,/);

    await body.fill("<b>Hola</b>\nTu pedido salió.");
    await page.getByRole("button", { name: "Enviar respuesta" }).dblclick();

    const replies = page.locator("[data-reply]");
    await expect(replies).toHaveCount(1);
    await expect(replies).toContainText("Andrés Gómez");
    await expect(replies.locator("[data-reply-body]")).toHaveText(
      "<b>Hola</b>\nTu pedido salió.",
      { useInnerText: true },
    );
    await expect(replies).toHaveAttribute("data-reply", "sent");
    await expect(page.locator("main [data-message-status]")).toHaveText(
      "Respondido",
    );
    await expect(body).toHaveValue("");
    await expect(subject).toHaveValue("Re: Un pedido");
    await page.reload();
    await expect(replies).toHaveCount(1);
  });

  for (const javaScriptEnabled of [true, false]) {
    test.describe(`respuesta ${javaScriptEnabled ? "con" : "sin"} JavaScript`, () => {
      test.use({ javaScriptEnabled });

      test("rechaza un texto vacío y conserva el asunto", async ({
        page,
        signInToPanel,
        inbox,
      }) => {
        await signInToPanel({ role: "admin" });
        await page.goto(`/admin/mensajes/${inbox.orderId}`);
        await page.waitForLoadState("networkidle");
        // Sin JavaScript el selector no puede llenar nada: no se ofrece.
        await expect(page.getByLabel("Plantilla")).toBeVisible({
          visible: javaScriptEnabled,
        });

        await page.getByLabel("Asunto").fill("Mi asunto");
        await page.getByRole("button", { name: "Enviar respuesta" }).click();

        await expect(
          page.getByText("Este campo es obligatorio."),
        ).toBeVisible();
        await expect(page.getByLabel("Asunto")).toHaveValue("Mi asunto");
        await expect(page.locator("[data-reply]")).toHaveCount(0);

        await page.getByLabel("Texto").fill("Ahora sí.");
        await page.getByRole("button", { name: "Enviar respuesta" }).click();

        await expect(page.locator("[data-reply]")).toHaveCount(1);
      });
    });
  }

  test("el HTML y los enlaces del cuerpo se ven como texto", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "admin" });

    await page.goto(`/admin/mensajes/${inbox.orderId}`);
    await page.waitForLoadState("networkidle");

    const body = page.locator("[data-message-body]");
    expect(await body.innerText()).toBe(HOSTILE_BODY);
    await expect(body.locator("*")).toHaveCount(0);
    expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  });

  for (const id of [MISSING_ID, "no-es-un-id"]) {
    test(`el id inexistente ${id} responde 404 dentro de la cáscara`, async ({
      page,
      signInToPanel,
    }) => {
      await signInToPanel({ role: "admin" });

      const response = await page.goto(`/admin/mensajes/${id}`);

      expect(response?.status()).toBe(404);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Ese mensaje no existe",
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Secciones", exact: true }),
      ).toBeVisible();
      await expectAccessibleWithoutOverflow(page);
    });
  }

  test("un comprador recibe el 404 del sitio, sin nada del panel", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "buyer" });

    for (const path of [
      "/admin/mensajes",
      `/admin/mensajes/${inbox.orderId}`,
    ]) {
      const response = await page.goto(path);

      expect(response?.status(), path).toBe(404);
      await expect(page.getByText("Laura Prueba")).toHaveCount(0);
      await expect(page.getByRole("complementary")).toHaveCount(0);
      await expect(page.getByText("Ese mensaje no existe")).toHaveCount(0);
    }
  });

  test("un staff vuelve al inicio del panel", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "staff" });

    await page.goto(`/admin/mensajes/${inbox.orderId}`);

    await expect(page).toHaveURL("/admin");
    await expect(page.getByText("Laura Prueba")).toHaveCount(0);
  });

  test("la tarjeta del resumen abre la bandeja filtrada por nuevos", async ({
    page,
    signInToPanel,
    inbox,
  }) => {
    await signInToPanel({ role: "admin" });
    await page.goto("/admin");
    await waitForSettledPage(page);

    await page
      .getByRole("main")
      .getByRole("link", { name: /Mensajes sin responder/ })
      .click();

    await expect(page).toHaveURL("/admin/mensajes?estado=new");
    await expect(page.getByLabel("Estado")).toHaveValue("new");
    await expect(
      page.locator(`a[href="/admin/mensajes/${inbox.orderId}"]`),
    ).toBeVisible();
  });
});
