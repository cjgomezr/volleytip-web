import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base, type BrowserContext, type Page } from "@playwright/test";

import { TEST_ENV } from "./test-env";

export { expect, type Page } from "@playwright/test";

// La foto del mockup hace de cualquier imagen del CDN: el dominio de las
// pruebas no existe, y una captura con la imagen rota (o a medio pedir)
// cambiaría según la red de quien corra la suite.
const STAND_IN_IMAGE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "docs",
  "mockups",
  "assets",
  "camilo-estudio.jpg",
);

// Un Turnstile de mentira que anota lo que la página le pide. El de verdad
// pinta su widget cuando la red se lo deja, y la página mide distinto de una
// corrida a otra.
const TURNSTILE_STAND_IN = `
  window.turnstileCalls = [];
  window.turnstile = {
    render(container, options) {
      window.turnstileCalls.push({
        method: "render",
        sitekey: options.sitekey,
        appearance: options.appearance,
      });
      // Como el de verdad: aunque no se vea, deja dentro su envoltura. El
      // campo del token no: cada prueba que envía un formulario pone el suyo.
      const wrapper = document.createElement("div");
      wrapper.append(document.createElement("div"));
      container.append(wrapper);
      // Lo que hace el de verdad cuando duda de alguien: avisa y se muestra.
      window.requireTurnstileInteraction = () => {
        options["before-interactive-callback"]();
        wrapper.style.height = "65px";
      };
      return "widget-de-prueba";
    },
    reset() { window.turnstileCalls.push({ method: "reset" }); },
    remove() { window.turnstileCalls.push({ method: "remove" }); },
  };
`;

const TURNSTILE_REQUESTS = "https://challenges.cloudflare.com/**";
// El dominio de las miniaturas de los tips que siembran las pruebas
// (`src/testing/tip-rows.ts`).
const THUMBNAIL_REQUESTS = "https://miniaturas.prueba.volleytip.test/**";
// Las de los videos del Bunny Stream simulado.
const BUNNY_THUMBNAIL_REQUESTS = `https://${TEST_ENV.BUNNY_STREAM_CDN_HOST}/**`;

// El logo de los correos: va con la dirección pública del sitio, que en las
// pruebas no existe.
const EMAIL_LOGO_REQUESTS = `${TEST_ENV.SITE_ORIGIN}/brand/wordmark.png`;
const EMAIL_LOGO = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "public",
  "brand",
  "wordmark.png",
);

// El reproductor de Bunny Stream. Su doble solo dice que cargó.
const PLAYER_REQUESTS = "https://player.mediadelivery.net/**";
const PLAYER_STAND_IN = `<!doctype html>
<html lang="es"><head><title>Reproductor de prueba</title></head>
<body style="margin:0;background:#000;color:#fff">Reproductor de prueba</body></html>`;

/**
 * Responde desde aquí lo que un contexto pide fuera del sitio: las imágenes
 * del CDN, las miniaturas de los tips, el logo de los correos, el reproductor
 * de Bunny y el script de Turnstile. El `test` de abajo lo hace solo con el contexto de cada prueba;
 * una prueba que abre el suyo con `browser.newContext()` tiene que llamarlo.
 */
export async function routeExternalRequests(
  context: BrowserContext,
): Promise<void> {
  for (const images of [
    `https://${TEST_ENV.IMAGE_CDN_HOST}/**`,
    THUMBNAIL_REQUESTS,
    BUNNY_THUMBNAIL_REQUESTS,
  ]) {
    await context.route(images, (route) =>
      route.fulfill({ path: STAND_IN_IMAGE, contentType: "image/jpeg" }),
    );
  }
  await context.route(EMAIL_LOGO_REQUESTS, (route) =>
    route.fulfill({ path: EMAIL_LOGO, contentType: "image/png" }),
  );
  await context.route(PLAYER_REQUESTS, (route) =>
    route.fulfill({ contentType: "text/html", body: PLAYER_STAND_IN }),
  );
  await context.route(TURNSTILE_REQUESTS, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: TURNSTILE_STAND_IN,
    }),
  );
}

/**
 * Espera a que todas las imágenes de la página estén pintadas. Las que cargan
 * al acercarse a la pantalla no se piden en una captura de página completa,
 * que no hace scroll: la captura saldría con o sin foto según el momento.
 * Una imagen rota hace fallar la espera en vez de quedar en la línea base.
 */
export async function waitForImages(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all(
      [...document.images].map(async (image) => {
        image.loading = "eager";
        await image.decode();
      }),
    );
  });
}

/**
 * El `test` de todas las specs. Ninguna prueba sale a la red por una imagen
 * del CDN ni por Turnstile.
 */
export const test = base.extend<{ externalRequests: undefined }>({
  externalRequests: [
    async ({ context }, use) => {
      await routeExternalRequests(context);
      await use(undefined);
    },
    { auto: true },
  ],
});
