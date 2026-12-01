import { describe, expect, it } from "vitest";

import { renderEmailBody } from "./email-body";

const CONTENT = {
  title: "Un <título>",
  paragraphs: ['Hola <script>alert("x")</script> & chao', "Segundo"],
};

describe("correo: cuerpo", () => {
  it("escapa en el HTML lo que escribió una persona", () => {
    const { html } = renderEmailBody({ language: "es", content: CONTENT });

    expect(html).not.toContain("<script>");
    expect(html).toContain(
      "Hola &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; chao",
    );
    expect(html).toContain("Un &lt;título&gt;");
  });

  it("el texto plano lleva el mismo contenido, sin escapar", () => {
    const { text } = renderEmailBody({ language: "es", content: CONTENT });

    expect(text).toBe(
      'Un <título>\n\nHola <script>alert("x")</script> & chao\n\nSegundo',
    );
  });

  it("declara el idioma del correo", () => {
    const { html } = renderEmailBody({ language: "en", content: CONTENT });

    expect(html).toContain('<html lang="en">');
  });
});
