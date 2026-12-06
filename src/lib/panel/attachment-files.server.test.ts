import { describe, expect, it } from "vitest";

import {
  EXECUTABLE_BYTES,
  JPEG_BYTES,
  PDF_BYTES,
  PNG_BYTES,
  WEBP_BYTES,
} from "~/testing/attachment-bytes";

import { cleanFileName, readAttachments } from "./attachment-files.server";

function formWith(...files: readonly File[]): FormData {
  const form = new FormData();
  for (const file of files) form.append("attachments", file);
  return form;
}

describe("adjuntos: tipo por contenido", () => {
  it.each([
    ["a.pdf", PDF_BYTES, "application/pdf"],
    ["a.jpg", JPEG_BYTES, "image/jpeg"],
    ["a.png", PNG_BYTES, "image/png"],
    ["a.webp", WEBP_BYTES, "image/webp"],
  ])("acepta %s por su contenido", async (name, bytes, contentType) => {
    const read = await readAttachments(
      formWith(new File([bytes], name, { type: "text/plain" })),
    );

    expect(read).toMatchObject({
      status: "accepted",
      files: [{ contentType, originalName: name, size: bytes.length }],
    });
  });

  it("rechaza un ejecutable renombrado y un archivo vacío, diciendo cuál", async () => {
    const read = await readAttachments(
      formWith(
        new File([EXECUTABLE_BYTES], "virus.pdf", { type: "application/pdf" }),
        new File([], "vacio.pdf"),
      ),
    );

    expect(read).toEqual({
      status: "invalid",
      problems: [
        { reason: "type", name: "virus.pdf" },
        { reason: "empty", name: "vacio.pdf" },
      ],
    });
  });

  it("ignora el campo de archivos sin nada elegido", async () => {
    expect(await readAttachments(formWith(new File([], "")))).toEqual({
      status: "accepted",
      files: [],
    });
  });

  it("rechaza el sexto archivo", async () => {
    const files = Array.from(
      { length: 6 },
      () => new File([PDF_BYTES], "a.pdf"),
    );

    expect(await readAttachments(formWith(...files))).toEqual({
      status: "invalid",
      problems: [{ reason: "count" }],
    });
  });
});

describe("adjuntos: nombre", () => {
  it.each([
    ["../../etc/passwd.pdf", "etc-passwd.pdf"],
    ["C:\\fotos\\camp.pdf", "C-fotos-camp.pdf"],
    ["guia...final..pdf", "guia.final.pdf"],
    ["Información <camp> #1?.pdf", "Informacion-camp-1.pdf"],
    ["🏐🏐.pdf", "archivo.pdf"],
    [".oculto", "oculto.pdf"],
  ])("limpia %s", (original, clean) => {
    expect(cleanFileName(original, "application/pdf")).toBe(clean);
  });

  it("acorta uno larguísimo", () => {
    const clean = cleanFileName(`${"a".repeat(500)}.pdf`, "application/pdf");

    expect(clean.length).toBeLessThanOrEqual(84);
    expect(clean.endsWith(".pdf")).toBe(true);
  });

  it("pone la extensión de lo que el archivo es", () => {
    expect(cleanFileName("foto.png", "image/jpeg")).toBe("foto.png.jpg");
    expect(cleanFileName("foto.JPEG", "image/jpeg")).toBe("foto.jpeg");
  });
});
