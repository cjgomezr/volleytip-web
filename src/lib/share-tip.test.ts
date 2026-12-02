import { describe, expect, it, vi } from "vitest";

import { shareTip, type ShareCapabilities } from "./share-tip";

const TIP = {
  title: "Recibe firme",
  url: "https://volleytip.test/tips/recibe-firme",
};

function abortError(): DOMException {
  return new DOMException("Cancelado", "AbortError");
}

describe("compartir tip: menú nativo", () => {
  it("abre el menú con el título y la dirección del tip", async () => {
    const share = vi.fn().mockResolvedValue(undefined);

    const outcome = await shareTip(TIP, { share });

    expect(share).toHaveBeenCalledWith({ title: TIP.title, url: TIP.url });
    expect(outcome).toBe("shared");
  });

  it("no es un error que la persona cancele el menú", async () => {
    const share = vi.fn().mockRejectedValue(abortError());
    const writeText = vi.fn();

    const outcome = await shareTip(TIP, { share, writeText });

    expect(outcome).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copia la dirección si el menú falla por otra razón", async () => {
    const share = vi.fn().mockRejectedValue(new Error("no permitido"));
    const writeText = vi.fn().mockResolvedValue(undefined);

    const outcome = await shareTip(TIP, { share, writeText });

    expect(writeText).toHaveBeenCalledWith(TIP.url);
    expect(outcome).toBe("copied");
  });
});

describe("compartir tip: copiar", () => {
  it("copia la dirección cuando no hay menú nativo", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    const outcome = await shareTip(TIP, { writeText });

    expect(writeText).toHaveBeenCalledWith(TIP.url);
    expect(outcome).toBe("copied");
  });

  it("avisa que falló cuando el portapapeles rechaza", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denegado"));

    expect(await shareTip(TIP, { writeText })).toBe("failed");
  });

  it("avisa que falló cuando el navegador no tiene ninguno de los dos", async () => {
    const capabilities: ShareCapabilities = {};

    expect(await shareTip(TIP, capabilities)).toBe("failed");
  });
});
