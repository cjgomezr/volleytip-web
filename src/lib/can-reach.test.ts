import { afterEach, describe, expect, it, vi } from "vitest";

import { canReach, REACH_TIMEOUT_MS } from "./can-reach";

const URL = "https://player.mediadelivery.net/embed/1/video";

// Una petición que no responde nunca: solo termina si la abortan.
function hangingFetch(_url: string, init: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () =>
      reject(new DOMException("abortada", "AbortError")),
    );
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("tip: reproductor, comprobar que responde", () => {
  it("responde que sí cuando la petición llega, sin pedir permiso de CORS", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);

    await expect(canReach(URL)).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({ mode: "no-cors" }),
    );
  });

  it("responde que no cuando algo corta la petición", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );

    await expect(canReach(URL)).resolves.toBe(false);
  });

  it("responde que no cuando pasa el plazo sin respuesta", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(hangingFetch));

    const answer = canReach(URL);
    await vi.advanceTimersByTimeAsync(REACH_TIMEOUT_MS);

    await expect(answer).resolves.toBe(false);
  });
});
