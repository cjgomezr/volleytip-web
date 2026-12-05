import { describe, expect, it } from "vitest";

import { renderEmail } from "./templates.server";

const SITE_ORIGIN = "https://sitio-de-prueba.volleytip.test";
const BODY = "Hola <script>alert(1)</script>\nSegunda línea\n\nCierre";

function render(language: "es" | "en"): ReturnType<typeof renderEmail> {
  return renderEmail(
    { template: "reply", data: { subject: "Re: <b>pedido</b>", body: BODY } },
    { language, siteOrigin: SITE_ORIGIN },
  );
}

describe("respuesta: texto", () => {
  it("usa el asunto escrito", () => {
    expect(render("es").subject).toBe("Re: <b>pedido</b>");
  });

  it("escapa el HTML y conserva los saltos de línea", () => {
    const { html } = render("es");

    expect(html).not.toContain("<script>");
    expect(html).toContain(
      "Hola &lt;script&gt;alert(1)&lt;/script&gt;<br>Segunda línea<br><br>Cierre",
    );
  });

  it("lleva el texto tal cual en la versión plana", () => {
    expect(render("es").text).toContain(BODY);
  });

  it("titula en el idioma del correo", () => {
    expect(render("es").text).toContain("Te respondemos");
    expect(render("en").text).toContain("Our reply");
  });
});
