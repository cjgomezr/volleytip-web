import { afterEach, describe, expect, it, vi } from "vitest";

import { canReach } from "./can-reach";

const URL = "https://player.mediadelivery.net/embed/1/video";

afterEach(() => vi.unstubAllGlobals());

describe("tip: reproductor, comprobar que responde", () => {
  it("responde que sí cuando la petición llega, sin pedir permiso de CORS", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);

    await expect(canReach(URL)).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(URL, { mode: "no-cors" });
  });

  it("responde que no cuando algo corta la petición", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );

    await expect(canReach(URL)).resolves.toBe(false);
  });
});
