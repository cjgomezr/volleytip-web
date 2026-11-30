import { useEffect, useRef, useState, type ReactElement } from "react";

import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import { getThumbnailSize, PLAYER_PERMISSIONS } from "~/lib/tip-player";
import type { TipOrientation } from "~/lib/tips";
import { useIsHydrated } from "~/lib/use-is-hydrated";
import { usePlayback, type PlaybackStatus } from "~/lib/use-playback";

import { TRANSITION_STYLES } from "../pressable-styles";

import { useBrokenImage } from "./use-broken-image";

const FRAME_ASPECT_STYLES: Readonly<Record<TipOrientation, string>> = {
  vertical: "aspect-[9/16]",
  horizontal: "aspect-video",
};

// Toda la miniatura reproduce. El anillo de foco va por dentro: por fuera lo
// recortaría el marco.
const PLAY_AREA_STYLES =
  "group absolute inset-0 flex size-full cursor-pointer items-center justify-center rounded-panel border-0 bg-transparent p-0 focused:-outline-offset-4";

const NOTICE_KEYS = {
  idle: undefined,
  checking: "tips.player.loading",
  reachable: undefined,
  unreachable: "tips.player.failed",
} as const satisfies Record<PlaybackStatus, MessageKey | undefined>;

interface TipPlayerProps {
  readonly title: string;
  /** El idioma del título, si no es el de la página. */
  readonly titleLang: string | undefined;
  readonly orientation: TipOrientation;
  readonly thumbnailUrl: string;
  /** La dirección del reproductor de este video en Bunny. */
  readonly playerUrl: string;
}

const FAILURE_BOX_STYLES =
  "rounded-control bg-brand-indigo p-3 text-center text-[14px] font-semibold text-balance";

// Un marco horizontal es bajo: el aviso lo taparía, así que va debajo. Uno
// vertical llena la pantalla de un celular y debajo no se vería: va dentro,
// bajo el círculo, sin recibir el toque para que todo el marco reintente. Los
// 52px son el radio del círculo de `PlayIcon` (36) más 16 de aire.
const FAILURE_STYLES: Readonly<Record<TipOrientation, string>> = {
  vertical: `pointer-events-none absolute inset-x-3 top-[calc(50%+52px)] ${FAILURE_BOX_STYLES}`,
  horizontal: `mt-3 block ${FAILURE_BOX_STYLES}`,
};

// Lo que se anuncia, y lo que se ve cuando no se pudo cargar. Existe desde
// antes para que el lector de pantalla note el cambio.
function PlaybackNotice({
  status,
  orientation,
}: {
  readonly status: PlaybackStatus;
  readonly orientation: TipOrientation;
}): ReactElement {
  const translate = useTranslate();
  const messageKey = NOTICE_KEYS[status];
  return (
    <span
      role="status"
      className={
        status === "unreachable" ? FAILURE_STYLES[orientation] : "sr-only"
      }
    >
      {messageKey === undefined ? "" : translate(messageKey)}
    </span>
  );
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

function PlayIcon(): ReactElement {
  return (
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
  );
}

// Antes de hidratar, o sin JavaScript, un botón no haría nada: es un enlace a
// la página del video en Bunny.
function PlayControl({
  playerUrl,
  hasFailed,
  onPlay,
}: {
  readonly playerUrl: string;
  readonly hasFailed: boolean;
  readonly onPlay: () => void;
}): ReactElement {
  const translate = useTranslate();
  const isHydrated = useIsHydrated();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Tras un fallo, el foco que estaba en el reproductor quedó en el documento.
  // Si la persona ya lo llevó a otra parte, allá se queda. Y si bajó a leer,
  // la página no se le mueve.
  useEffect(() => {
    const isFocusLost = document.activeElement === document.body;
    if (hasFailed && isFocusLost) {
      buttonRef.current?.focus({ preventScroll: true });
    }
  }, [hasFailed]);
  const label = translate("tips.player.play");
  if (!isHydrated) {
    return (
      <a href={playerUrl} aria-label={label} className={PLAY_AREA_STYLES}>
        <PlayIcon />
      </a>
    );
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      onClick={onPlay}
      className={PLAY_AREA_STYLES}
    >
      <PlayIcon />
    </button>
  );
}

// No se ve hasta que carga y Bunny responde: si algo impide cargarlo, queda la
// miniatura. Recibe el foco porque el botón que se tocó desaparece.
function PlayerFrame({
  src,
  title,
  lang,
  isReachable,
}: {
  readonly src: string;
  readonly title: string;
  readonly lang: string | undefined;
  readonly isReachable: boolean;
}): ReactElement {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const isShown = isLoaded && isReachable;
  useEffect(() => frameRef.current?.focus(), []);
  return (
    <>
      {isShown ? null : (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="size-[72px] animate-spin rounded-pill border-4 border-brand-lime border-t-brand-night motion-reduce:animate-none" />
        </span>
      )}
      <iframe
        ref={frameRef}
        src={src}
        title={title}
        lang={lang}
        allow={PLAYER_PERMISSIONS}
        allowFullScreen
        onLoad={() => setIsLoaded(true)}
        className={`absolute inset-0 size-full rounded-panel border-0 ${isShown ? "" : "opacity-0"}`}
      />
    </>
  );
}

/**
 * La miniatura con el botón de reproducir. El reproductor de Bunny solo se
 * pide al tocarlo (NFR-001). El marco reserva su espacio según la orientación.
 * Quien lo usa le pone como `key` el tip, para que otro empiece sin reproducir.
 */
export function TipPlayer({
  title,
  titleLang,
  orientation,
  thumbnailUrl,
  playerUrl,
}: TipPlayerProps): ReactElement {
  const translate = useTranslate();
  const { status, play } = usePlayback(playerUrl);
  const isStarted = status === "checking" || status === "reachable";
  const notice = <PlaybackNotice status={status} orientation={orientation} />;
  return (
    <>
      <div
        className={`relative w-full overflow-hidden rounded-panel bg-brand-indigo ${FRAME_ASPECT_STYLES[orientation]}`}
      >
        <PlayerThumbnail url={thumbnailUrl} orientation={orientation} />
        {isStarted ? (
          <PlayerFrame
            src={playerUrl}
            title={translate("tips.player.title", { title })}
            lang={titleLang}
            isReachable={status === "reachable"}
          />
        ) : (
          <PlayControl
            playerUrl={playerUrl}
            hasFailed={status === "unreachable"}
            onPlay={play}
          />
        )}
        {orientation === "vertical" ? notice : null}
      </div>
      {orientation === "horizontal" ? notice : null}
    </>
  );
}
