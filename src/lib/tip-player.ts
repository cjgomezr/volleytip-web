// El reproductor de Bunny Stream de un tip. El navegador carga este archivo.
//
// Dirección y permisos según https://bunny.net/docs/stream-embedding-videos,
// consultada el 30 de noviembre de 2026. `autoplay` viene encendido por
// defecto, que es lo que se quiere al tocar reproducir.

import type { TipOrientation } from "./tips";

const PLAYER_ORIGIN = "https://player.mediadelivery.net";

/** Los permisos que Bunny recomienda para su `iframe`. */
export const PLAYER_PERMISSIONS =
  "autoplay; encrypted-media; picture-in-picture; fullscreen";

export interface PlayerVideo {
  readonly libraryId: string;
  readonly videoId: string;
}

export function buildPlayerUrl({ libraryId, videoId }: PlayerVideo): string {
  return `${PLAYER_ORIGIN}/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}`;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

// Solo fijan la proporción: el tamaño en pantalla lo pone el CSS.
const THUMBNAIL_SIZES: Readonly<Record<TipOrientation, Size>> = {
  vertical: { width: 1080, height: 1920 },
  horizontal: { width: 1920, height: 1080 },
};

export function getThumbnailSize(orientation: TipOrientation): Size {
  return THUMBNAIL_SIZES[orientation];
}
