import { afterEach, describe, expect, it, vi } from "vitest";

import type { TipDetail } from "~/lib/tip-detail.server";
import { TEST_ENV } from "../../tests/support/test-env";
import {
  buildTextLanguages,
  buildTipDetail,
  buildTipText,
} from "~/testing/tip-detail-data";

import { loader, meta } from "./tip";

vi.mock("~/lib/tip-detail.server", () => ({ loadTipDetail: vi.fn() }));
const { loadTipDetail } = await import("~/lib/tip-detail.server");
const detailMock = vi.mocked(loadTipDetail);

const ORIGIN = TEST_ENV.SITE_ORIGIN;

type LoaderData = Awaited<ReturnType<typeof loader>>;
type Descriptors = ReturnType<typeof meta>;

function load(path: string, slug = "recibe-firme"): Promise<LoaderData> {
  const request = new Request(`http://localhost${path}`);
  return loader({ request, params: { slug } } as Parameters<typeof loader>[0]);
}

async function readMeta(
  path: string,
  detail: TipDetail = buildTipDetail(),
): Promise<Descriptors> {
  detailMock.mockResolvedValue(detail);
  const loaderData = await load(path);
  return meta({ loaderData } as Parameters<typeof meta>[0]);
}

function findContent(descriptors: Descriptors, key: string): unknown {
  const found = descriptors.find(
    (entry) =>
      ("name" in entry && entry.name === key) ||
      ("property" in entry && entry.property === key),
  );
  return found && "content" in found ? found.content : undefined;
}

function findJsonLd(descriptors: Descriptors): unknown {
  const found = descriptors.find((entry) => "script:ld+json" in entry);
  if (found === undefined) throw new Error("No hay datos estructurados.");
  return "script:ld+json" in found ? found["script:ld+json"] : undefined;
}

afterEach(() => detailMock.mockReset());

describe("tip: lectura", () => {
  it("pide el tip de la dirección en el idioma de la página", async () => {
    detailMock.mockResolvedValue(buildTipDetail());

    const data = await load("/en/tips/recibe-firme");

    expect(detailMock).toHaveBeenCalledWith("en", "recibe-firme");
    expect(data.language).toBe("en");
    expect(data.tip).toEqual(buildTipDetail());
  });

  // La lectura da nulo para un borrador, un retirado, un programado y uno que
  // no existe: contra la base está en `src/db/tip-detail.integration.test.ts`.
  it("responde 404 cuando no hay un tip público en esa dirección", async () => {
    detailMock.mockResolvedValue(null);

    await expect(load("/tips/no-existe", "no-existe")).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("al navegador le llega la librería y nunca la llave de Bunny", async () => {
    detailMock.mockResolvedValue(buildTipDetail());

    const data = await load("/tips/recibe-firme");

    expect(data.libraryId).toBe(TEST_ENV.BUNNY_STREAM_LIBRARY_ID);
    expect(JSON.stringify(data)).not.toContain(TEST_ENV.BUNNY_STREAM_API_KEY);
  });
});

describe("tip: meta", () => {
  it("tiene título y descripción propios del tip", async () => {
    const descriptors = await readMeta("/tips/recibe-firme");

    expect(descriptors).toContainEqual({
      title: "Recibe con los brazos firmes · VolleyTip",
    });
    expect(findContent(descriptors, "description")).toBe(
      "El balón sale alto y cerca de la red",
    );
  });

  it("sin frase de logro la descripción nombra el tip, el fundamento y el nivel", async () => {
    const descriptors = await readMeta(
      "/tips/recibe-firme",
      buildTipDetail({ text: buildTipText({ achievement: null }) }),
    );

    expect(findContent(descriptors, "description")).toBe(
      "Recibe con los brazos firmes: video de voleibol de recepción, nivel básico.",
    );
  });

  it("en inglés sin frase en inglés la descripción es en inglés", async () => {
    const descriptors = await readMeta(
      "/en/tips/recibe-firme",
      buildTipDetail({ textLanguages: buildTextLanguages("es") }),
    );

    expect(findContent(descriptors, "description")).toBe(
      "Recibe con los brazos firmes: a volleyball video about reception, basic level.",
    );
  });

  it("comparte la miniatura y la dirección canónica", async () => {
    const descriptors = await readMeta("/en/tips/recibe-firme");

    expect(findContent(descriptors, "og:image")).toBe(
      "https://miniaturas.prueba.volleytip.test/uno.jpg",
    );
    expect(findContent(descriptors, "og:url")).toBe(
      `${ORIGIN}/en/tips/recibe-firme`,
    );
    expect(findContent(descriptors, "og:title")).toBe(
      "Recibe con los brazos firmes · VolleyTip",
    );
    expect(findContent(descriptors, "og:description")).toBe(
      findContent(descriptors, "description"),
    );
    expect(findContent(descriptors, "twitter:card")).toBe(
      "summary_large_image",
    );
  });

  it("declara un VideoObject con lo que piden los buscadores", async () => {
    const descriptors = await readMeta("/tips/recibe-firme");

    expect(findJsonLd(descriptors)).toEqual({
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: "Recibe con los brazos firmes",
      description: "El balón sale alto y cerca de la red",
      thumbnailUrl: "https://miniaturas.prueba.volleytip.test/uno.jpg",
      uploadDate: "2026-11-01T12:00:00+00:00",
      duration: "PT52S",
      embedUrl: `https://player.mediadelivery.net/embed/${TEST_ENV.BUNNY_STREAM_LIBRARY_ID}/video-1`,
      url: `${ORIGIN}/tips/recibe-firme`,
      // El audio de los videos es en español.
      inLanguage: "es",
    });
  });

  it("sin datos (una página de error) no declara nada", () => {
    expect(
      meta({ loaderData: undefined } as unknown as Parameters<typeof meta>[0]),
    ).toEqual([]);
  });
});
