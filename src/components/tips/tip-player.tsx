import { useEffect, useRef, useState, type ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";
import {
  buildPlayerUrl,
  getThumbnailSize,
  PLAYER_PERMISSIONS,
} from "~/lib/tip-player";
import type { TipOrientation } from "~/lib/tips";

import { TRANSITION_STYLES } from "../pressable-styles";

import { useBrokenImage } from "./use-broken-image";

const FRAME_ASPECT_STYLES: Readonly<Record<TipOrientation, string>> = {
  vertical: "aspect-[9/16]",
  horizontal: "aspect-video",
};

interface TipPlayerProps {
  readonly title: string;
  readonly orientation: TipOrientation;
  readonly thumbnailUrl: string;
  readonly libraryId: string;
  readonly videoId: string;
}

// La miniatura es lo más grande de la página al abrirla (LCP): carga con
// prioridad. Viene de Bunny Stream y no pasa por `OptimizedImage` (decisión 4
// del PRD de W4).
function PlayerThumbnail({
  url,
  orientation,
}: {
  readonly url: string;
  readonly orientation: TipOrientation;
}): ReactElement {
  const { imageRef, isBroken, markBroken } = useBrokenImage(url);
  return (
    <img
      ref={imageRef}
      onError={markBroken}
      src={url}
      alt=""
      {...getThumbnailSize(orientation)}
      loading="eager"
      fetchPriority="high"
      className={`absolute inset-0 size-full object-cover ${isBroken ? "opacity-0" : ""}`}
    />
  );
}

// Toda la miniatura es el botón. El anillo de foco va por dentro: por fuera lo
// recortaría el marco.
function PlayButton({ onPlay }: { readonly onPlay: () => void }): ReactElement {
  const translate = useTranslate();
  return (
    <button
      type="button"
      aria-label={translate("tips.player.play")}
      onClick={onPlay}
      className="group absolute inset-0 flex size-full cursor-pointer items-center justify-center rounded-panel border-0 bg-transparent p-0 focused:-outline-offset-4"
    >
      <span
        className={`flex size-[72px] items-center justify-center rounded-pill bg-brand-lime text-brand-night group-hover:bg-brand-mist group-active:bg-brand-mist ${TRANSITION_STYLES}`}
      >
        <svg
          aria-hidden="true"
          focusable="false"
          width={26}
          height={26}
          viewBox="0 0 24 24"
        >
          <path d="M7 4l13 8-13 8z" fill="currentColor" />
        </svg>
      </span>
    </button>
  );
}

// Se ve cuando termina de cargar: si algo impide cargarlo, queda la miniatura.
// Recibe el foco porque el botón que se tocó desaparece.
function PlayerFrame({
  src,
  title,
}: {
  readonly src: string;
  readonly title: string;
}): ReactElement {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  useEffect(() => frameRef.current?.focus(), []);
  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      allow={PLAYER_PERMISSIONS}
      allowFullScreen
      onLoad={() => setIsLoaded(true)}
      className={`absolute inset-0 size-full border-0 ${isLoaded ? "" : "opacity-0"}`}
    />
  );
}

/**
 * La miniatura con el botón de reproducir. El reproductor de Bunny solo se
 * pide al tocarlo (NFR-001). El marco reserva su espacio según la orientación.
 * Quien lo usa le pone como `key` el tip, para que otro empiece sin reproducir.
 */
export function TipPlayer({
  title,
  orientation,
  thumbnailUrl,
  libraryId,
  videoId,
}: TipPlayerProps): ReactElement {
  const translate = useTranslate();
  const [isPlaying, setIsPlaying] = useState(false);
  return (
    <div
      className={`relative w-full overflow-hidden rounded-panel bg-brand-indigo ${FRAME_ASPECT_STYLES[orientation]}`}
    >
      <PlayerThumbnail url={thumbnailUrl} orientation={orientation} />
      {isPlaying ? (
        <PlayerFrame
          src={buildPlayerUrl({ libraryId, videoId })}
          title={translate("tips.player.title", { title })}
        />
      ) : (
        <PlayButton onPlay={() => setIsPlaying(true)} />
      )}
    </div>
  );
}
