import { normalizeText } from "../admin/site-texts";
import type { TipImportOrder, TipImportQuery } from "../admin/tip-import";
import type { BunnyVideo } from "../bunny/stream";
import { describeVideo } from "./tip-video.server";

// Cuáles de los videos pendientes pide la dirección, y en qué orden. Lo usan
// la lista y "Importar todos", para que digan lo mismo.

type Comparison = (first: BunnyVideo, second: BunnyVideo) => number;

const titleCollator = new Intl.Collator("es", {
  sensitivity: "base",
  numeric: true,
});

// Las marcas que deja la descomposición, menos la virgulilla de la eñe: en
// español es otra letra, no una ene con tilde.
const ACCENTS = /(?!(?<=n)\u0303)\p{M}/gu;

/** Sin mayúsculas ni tildes, para comparar lo escrito con el título. */
function foldText(text: string): string {
  return normalizeText(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(ACCENTS, "");
}

/** Lo que falta va al final, se ordene hacia donde se ordene. */
function compareKnown(
  first: string | null,
  second: string | null,
  compare: (first: string, second: string) => number,
): number {
  if (first === null || second === null) {
    return Number(first === null) - Number(second === null);
  }
  return compare(first, second);
}

// Las fechas son ISO en UTC: se ordenan como texto.
function compareDates(first: string, second: string): number {
  if (first === second) return 0;
  return first < second ? -1 : 1;
}

function readTitle({ title }: BunnyVideo): string | null {
  const text = normalizeText(title);
  return text === "" ? null : text;
}

const COMPARISONS: Readonly<Record<TipImportOrder, Comparison>> = {
  newest: (first, second) =>
    compareKnown(first.uploadedAt, second.uploadedAt, (a, b) =>
      compareDates(b, a),
    ),
  oldest: (first, second) =>
    compareKnown(first.uploadedAt, second.uploadedAt, compareDates),
  title: (first, second) =>
    compareKnown(readTitle(first), readTitle(second), (a, b) =>
      titleCollator.compare(a, b),
    ),
};

export function selectVideos(
  pending: readonly BunnyVideo[],
  { search, orientation, status, order }: TipImportQuery,
): readonly BunnyVideo[] {
  const wanted = foldText(search);
  return pending
    .filter(
      (video) =>
        foldText(video.title).includes(wanted) &&
        (status === null || video.status === status) &&
        // La orientación que muestra la tarjeta: sin medir no se sabe.
        (orientation === null ||
          describeVideo(video).orientation === orientation),
    )
    .sort(COMPARISONS[order]);
}
