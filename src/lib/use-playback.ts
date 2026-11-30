import { useState } from "react";

import { canReach } from "./can-reach";

/** Sin tocar, preguntando si Bunny responde, respondió, o no se pudo. */
export type PlaybackStatus = "idle" | "checking" | "reachable" | "unreachable";

interface Playback {
  readonly status: PlaybackStatus;
  readonly play: () => void;
}

// Un `iframe` avisa que cargó también cuando muestra la página de error del
// navegador (un bloqueador, un dominio que no resuelve). Por eso, a la vez que
// se monta, se pide la misma dirección: si esa petición falla, el reproductor
// no cargó.
export function usePlayback(playerUrl: string): Playback {
  const [status, setStatus] = useState<PlaybackStatus>("idle");
  function play(): void {
    setStatus("checking");
    void canReach(playerUrl).then((isReachable) => {
      setStatus(isReachable ? "reachable" : "unreachable");
    });
  }
  return { status, play };
}
