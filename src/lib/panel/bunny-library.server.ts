import { openBunnyStream } from "../bunny/open-bunny-stream.server";
import type { BunnyVideo } from "../bunny/stream";
import { serverEnv } from "../env.server";

// El máximo que admite Bunny: la librería cabe en una o dos páginas.
const BUNNY_PAGE_SIZE = 1000;

/**
 * Todos los videos de la librería, o `null` si Bunny no respondió. Se pide la
 * lista completa porque los que ya son tips se quitan aquí: paginar contra
 * Bunny dejaría páginas a medias.
 */
export async function readBunnyLibrary(): Promise<
  readonly BunnyVideo[] | null
> {
  const stream = openBunnyStream(serverEnv);
  // Si alguien sube un video mientras se pagina, otro se repite en la página
  // siguiente.
  const videos = new Map<string, BunnyVideo>();
  let received = 0;
  for (let page = 1; ; page += 1) {
    const result = await stream.listVideos({
      page,
      itemsPerPage: BUNNY_PAGE_SIZE,
    });
    if (!result.ok) {
      console.error(result.error.detail);
      return null;
    }
    for (const video of result.value.videos) videos.set(video.id, video);
    received += result.value.videos.length;
    const isEmptyPage = result.value.videos.length === 0;
    if (isEmptyPage || received >= result.value.totalItems) {
      return [...videos.values()];
    }
  }
}
