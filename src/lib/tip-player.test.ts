import { describe, expect, it } from "vitest";

import { buildPlayerUrl, getThumbnailSize } from "./tip-player";

describe("tip: reproductor", () => {
  it("la dirección del reproductor lleva la librería y el video", () => {
    expect(buildPlayerUrl({ libraryId: "100000", videoId: "video-1" })).toBe(
      "https://player.mediadelivery.net/embed/100000/video-1",
    );
  });

  it("un id de video raro no cambia la ruta de la dirección", () => {
    expect(buildPlayerUrl({ libraryId: "1", videoId: "a/../b?c" })).toBe(
      "https://player.mediadelivery.net/embed/1/a%2F..%2Fb%3Fc",
    );
  });

  it.each([
    ["vertical", { width: 1080, height: 1920 }],
    ["horizontal", { width: 1920, height: 1080 }],
  ] as const)("la miniatura de un tip %s declara su tamaño", (kind, size) => {
    expect(getThumbnailSize(kind)).toEqual(size);
  });
});
