import { useEffect, useRef, useState, type RefObject } from "react";

interface BrokenImage {
  readonly imageRef: RefObject<HTMLImageElement | null>;
  readonly isBroken: boolean;
  readonly markBroken: () => void;
}

// Una imagen que no carga pinta su icono roto aun con `alt` vacío: se oculta.
// La que falló antes de hidratar ya no avisa, así que se le pregunta.
export function useBrokenImage(url: string): BrokenImage {
  const imageRef = useRef<HTMLImageElement>(null);
  const [brokenUrl, setBrokenUrl] = useState<string>();
  useEffect(() => {
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth === 0) setBrokenUrl(url);
  }, [url]);
  return {
    imageRef,
    isBroken: brokenUrl === url,
    markBroken: () => setBrokenUrl(url),
  };
}
