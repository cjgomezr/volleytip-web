import { describe, expect, it } from "vitest";

import {
  findDeclaredProblems,
  findLimitProblems,
  formatFileSize,
  MAX_ATTACHMENTS_BYTES,
  shortenFileName,
} from "./reply-attachments";

const sized = (...sizes: number[]): { size: number }[] =>
  sizes.map((size) => ({ size }));
const MB = 1024 * 1024;

describe("adjuntos: límites", () => {
  it("acepta cinco archivos que juntos pesan 10 MB", () => {
    expect(
      findLimitProblems(sized(2 * MB, 2 * MB, 2 * MB, 2 * MB, 2 * MB)),
    ).toEqual([]);
    expect(MAX_ATTACHMENTS_BYTES).toBe(10 * MB);
  });

  it("rechaza el sexto", () => {
    expect(findLimitProblems(sized(1, 1, 1, 1, 1, 1))).toEqual([
      { reason: "count" },
    ]);
  });

  it("rechaza lo que juntos pasa de 10 MB", () => {
    expect(findLimitProblems(sized(5 * MB, 5 * MB, 1))).toEqual([
      { reason: "size" },
    ]);
  });

  it("antes de enviar dice cuál sobra por tipo y cuál está vacío", () => {
    expect(
      findDeclaredProblems([
        { name: "guia.PDF", size: 10 },
        { name: "foto.jpeg", size: 10 },
        { name: "hoja.docx", size: 10 },
        { name: "nada.png", size: 0 },
      ]),
    ).toEqual([
      { reason: "type", name: "hoja.docx" },
      { reason: "empty", name: "nada.png" },
    ]);
  });
});

describe("adjuntos: lo que dice el navegador", () => {
  it("deja pasar un .jfif que dice ser JPEG", () => {
    const file = { name: "foto.jfif", size: 1, type: "image/jpeg" };

    expect(findDeclaredProblems([file])).toEqual([]);
  });
});

describe("adjuntos: nombre en pantalla", () => {
  it("recorta uno largo y conserva su extensión", () => {
    const shown = shortenFileName(`${"a".repeat(200)}.pdf`);

    expect([...shown].length).toBeLessThanOrEqual(48);
    expect(shown).toMatch(/^a+….pdf$/);
  });

  it("deja igual uno corto", () => {
    expect(shortenFileName("Guía del camp.pdf")).toBe("Guía del camp.pdf");
  });

  it("dice el tamaño en el idioma del panel", () => {
    expect(formatFileSize(1, "es")).toBe("1 kB");
    expect(formatFileSize(1.5 * MB, "es")).toBe("1,5 MB");
    expect(formatFileSize(1.5 * MB, "en")).toBe("1.5 MB");
  });
});
