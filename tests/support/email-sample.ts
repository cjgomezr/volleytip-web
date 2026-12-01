import type { Page } from "@playwright/test";

import { expect } from "./test";
import { waitForSettledPage } from "./page-ready";

/** Las franjas como las nombra la dirección de `/dev/correos`. */
export const EMAIL_BAND_PARAMS = ["lima", "rojo", "noche", "clara"] as const;

/**
 * Abre `/dev/correos` y espera a que cada correo tenga el alto de su
 * contenido y su logo pintado.
 */
export async function openEmailSamples(
  page: Page,
  query: string,
): Promise<void> {
  await page.goto(`/dev/correos${query}`);
  await waitForSettledPage(page);
  const frames = page.locator("iframe");
  await expect(frames.first()).toBeVisible();
  await expect(page.locator("iframe[data-measured]")).toHaveCount(
    await frames.count(),
  );
  for (const frame of page.frames()) {
    await frame.evaluate(async () => {
      await Promise.all([...document.images].map((image) => image.decode()));
    });
  }
}
