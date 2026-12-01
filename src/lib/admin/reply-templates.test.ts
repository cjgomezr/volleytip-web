import { describe, expect, it } from "vitest";

import { applyReplyTemplate } from "./reply-templates";

const TEMPLATE = {
  subject: "Hola {nombre}",
  body: "Hola {nombre},\n\nGracias, {nombre}.",
};

describe("plantillas de respuesta: reemplazo", () => {
  it("reemplaza cada {nombre} por el nombre de la persona", () => {
    expect(applyReplyTemplate(TEMPLATE, { name: "Ana Ruiz" })).toEqual({
      subject: "Hola Ana Ruiz",
      body: "Hola Ana Ruiz,\n\nGracias, Ana Ruiz.",
    });
  });

  it("deja el texto igual si la plantilla no trae la marca", () => {
    const plain = { subject: "Camps", body: "Hola.\n{Nombre} {apellido}" };

    expect(applyReplyTemplate(plain, { name: "Ana" })).toEqual(plain);
  });

  it("un nombre con HTML entra como texto, tal cual", () => {
    const { body } = applyReplyTemplate(
      { subject: "", body: "Hola {nombre}" },
      { name: "<img src=x onerror=alert(1)>" },
    );

    expect(body).toBe("Hola <img src=x onerror=alert(1)>");
  });

  it.each(["$& $1 $$", "{nombre}"])(
    "no interpreta lo que traiga el nombre (%s)",
    (name) => {
      const { body } = applyReplyTemplate(
        { subject: "", body: "Hola {nombre}." },
        { name },
      );

      expect(body).toBe(`Hola ${name}.`);
    },
  );
});
