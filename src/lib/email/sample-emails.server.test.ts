import { describe, expect, it } from "vitest";

import { buildSampleList, parseBandParam } from "./sample-emails.server";
import { EMAIL_TEMPLATE_NAMES } from "./templates.server";

const SITE_ORIGIN = "https://sitio-de-prueba.volleytip.test";

describe("muestra de correos: franjas de la dirección", () => {
  it.each([
    ["lima", "lime"],
    ["rojo", "red"],
    ["noche", "night"],
    ["clara", "light"],
  ])("%s es la franja %s", (param, band) => {
    expect(parseBandParam(param)).toEqual({ ok: true, band });
  });

  it("sin franja deja la de cada plantilla", () => {
    expect(parseBandParam(null)).toEqual({ ok: true, band: undefined });
  });

  it("rechaza una franja que no existe", () => {
    expect(parseBandParam("verde")).toEqual({ ok: false });
  });
});

describe("muestra de correos: lista", () => {
  it("trae cada plantilla registrada en los dos idiomas", () => {
    const list = buildSampleList({ siteOrigin: SITE_ORIGIN, band: undefined });

    expect(list.map(({ template }) => template)).toEqual(EMAIL_TEMPLATE_NAMES);
    for (const { samples } of list) {
      expect(samples.map(({ language }) => language)).toEqual(["es", "en"]);
    }
  });

  it("cada muestra lleva asunto, texto y la dirección de su vista", () => {
    const [first] = buildSampleList({ siteOrigin: SITE_ORIGIN, band: "red" });
    const english = first?.samples[1];

    expect(english).toMatchObject({
      language: "en",
      subject: "VolleyTip test email",
      previewPath: "/dev/correos/vista?plantilla=sample&idioma=en&franja=rojo",
    });
    expect(english?.text).toContain("Test email");
  });
});
