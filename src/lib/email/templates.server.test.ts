import { describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "~/lib/i18n/languages";

import {
  EMAIL_TEMPLATE_NAMES,
  renderEmail,
  renderSampleEmail,
} from "./templates.server";

const SITE_ORIGIN = "https://sitio-de-prueba.volleytip.test";
const CASES = EMAIL_TEMPLATE_NAMES.flatMap((name) =>
  SUPPORTED_LANGUAGES.map(({ code }) => ({ name, language: code })),
);

describe("plantillas registradas", () => {
  it("registra la plantilla de ejemplo", () => {
    expect(EMAIL_TEMPLATE_NAMES).toContain("sample");
  });

  it.each(CASES)(
    "$name en $language sale con el esqueleto y sus datos de ejemplo",
    ({ name, language }) => {
      const email = renderSampleEmail(name, {
        language,
        siteOrigin: SITE_ORIGIN,
      });

      expect(email.subject).not.toBe("");
      expect(email.html).toContain(`<html lang="${language}">`);
      expect(email.html).toContain(`${SITE_ORIGIN}/brand/wordmark.png`);
      expect(email.html).toContain("+57 314 648 6275");
      expect(email.text).toContain("+57 314 648 6275");
    },
  );

  it("la muestra puede pedir otra franja sin cambiar el resto", () => {
    const options = { language: "es", siteOrigin: SITE_ORIGIN } as const;

    const own = renderSampleEmail("sample", options);
    const red = renderSampleEmail("sample", { ...options, band: "red" });

    expect(red.html).not.toBe(own.html);
    expect(red.text).toBe(own.text);
  });

  it("la de ejemplo lleva un botón que va al sitio, escrito en el texto", () => {
    const email = renderEmail(
      { template: "sample", data: { name: "<b>Ana</b>" } },
      { language: "es", siteOrigin: SITE_ORIGIN },
    );

    expect(email.text).toContain(`Visitar volleytip.com: ${SITE_ORIGIN}`);
    expect(email.html).toContain("&lt;b&gt;Ana&lt;/b&gt;");
    expect(email.html).not.toContain("<b>Ana</b>");
  });
});
