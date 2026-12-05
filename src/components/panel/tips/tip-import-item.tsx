import type { ReactElement } from "react";

import {
  TIP_ORIENTATION_NAME_KEYS,
  TIP_VIDEO_STATUS_KEYS,
} from "~/lib/admin/tip-editor";
import {
  TIP_IMPORT_FIELD,
  type TipImportVideoView,
} from "~/lib/admin/tip-import";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";

import { TRANSITION_STYLES } from "../../pressable-styles";

// Proporción vertical 3:4, como los videos de los tips.
const THUMBNAIL_WIDTH = 270;
const THUMBNAIL_HEIGHT = 360;
const THUMBNAIL_STYLES = "aspect-[3/4] w-full rounded-control";

const NOT_PICKABLE_KEYS: Readonly<
  Record<Exclude<TipImportVideoView["status"], "ready">, MessageKey>
> = {
  processing: "panel.tips.import.processing",
  failed: "panel.tips.import.failed",
};

// Con tres columnas junto a la barra lateral (de 768 a 1023 px) la tarjeta
// mide unos 144 px: lleva menos relleno y un título más chico para que una
// palabra larga no se parta por la mitad.
const CARD_STYLES =
  "flex h-full min-w-0 flex-col gap-3 rounded-card border-2 bg-surface-light p-3 md:max-lg:p-2";
const TITLE_STYLES =
  "max-w-full text-[17px] leading-[24px] font-bold [overflow-wrap:anywhere] md:max-lg:text-[15px] md:max-lg:leading-[22px]";
// La tarjeta entera marca la casilla y lleva su anillo de foco. El paso por
// encima no aplica a lo elegido ni a lo presionado: taparía su borde.
const PICKABLE_STYLES = `cursor-pointer border-transparent not-has-checked:not-active:hovered:border-line-light has-checked:border-brand-night has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-3 has-[input:focus-visible]:outline-brand-night active:border-brand-indigo ${TRANSITION_STYLES}`;
const BLOCKED_STYLES = "cursor-not-allowed border-transparent";

// El título va al lado: la miniatura es decorativa y su `alt` queda vacío.
function Thumbnail({ url }: { readonly url: string | null }): ReactElement {
  const translate = useTranslate();
  if (url === null) {
    return (
      <span
        className={`flex items-center justify-center bg-line-light p-1 text-center text-[11px] leading-[1.3] font-bold text-ink-subtle ${THUMBNAIL_STYLES}`}
      >
        {translate("panel.tips.noThumbnail")}
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      width={THUMBNAIL_WIDTH}
      height={THUMBNAIL_HEIGHT}
      loading="lazy"
      className={`block bg-brand-indigo object-cover ${THUMBNAIL_STYLES}`}
    />
  );
}

// Va dentro de una etiqueta, que solo admite elementos de línea.
function Facts({
  duration,
  orientation,
}: Pick<TipImportVideoView, "duration" | "orientation">): ReactElement {
  const translate = useTranslate();
  const unknown = translate("panel.tips.editor.video.unknown");
  const facts = [
    {
      label: translate("panel.tips.editor.video.duration"),
      value: duration ?? unknown,
    },
    {
      label: translate("panel.tips.editor.video.orientation"),
      value:
        orientation === null
          ? unknown
          : translate(TIP_ORIENTATION_NAME_KEYS[orientation]),
    },
  ];
  return (
    <span className="flex max-w-full flex-wrap gap-x-4 gap-y-1 text-[14px] leading-[1.5]">
      {facts.map(({ label, value }) => (
        // En una tarjeta angosta el valor baja entero a la línea siguiente,
        // en vez de salirse o partirse.
        <span key={label} className="flex min-w-0 flex-wrap gap-x-1">
          <span className="text-ink-subtle">{label}:</span>
          <span className="font-bold whitespace-nowrap">{value}</span>
        </span>
      ))}
    </span>
  );
}

// La fecha larga no cabe en una línea de una tarjeta angosta: aquí sí parte.
function Uploaded({
  uploaded,
}: Pick<TipImportVideoView, "uploaded">): ReactElement | null {
  const translate = useTranslate();
  if (uploaded === null) return null;
  return (
    <span className="flex max-w-full flex-wrap gap-x-1 text-[14px] leading-[1.5]">
      <span className="text-ink-subtle">
        {translate("panel.tips.import.uploaded")}:
      </span>
      <time dateTime={uploaded.dateTime} className="font-bold">
        {uploaded.date}
      </time>
    </span>
  );
}

function Blocked({
  status,
}: {
  readonly status: keyof typeof NOT_PICKABLE_KEYS;
}): ReactElement {
  const translate = useTranslate();
  return (
    <>
      <span className="inline-block rounded-pill bg-brand-mist px-3 py-1 text-[13px] leading-[1.4] font-bold text-brand-night">
        {translate(TIP_VIDEO_STATUS_KEYS[status])}
      </span>
      <span className="flex items-start gap-2 text-[14px] leading-[1.5] font-semibold">
        <span aria-hidden="true">⚠</span>
        {translate(NOT_PICKABLE_KEYS[status])}
      </span>
    </>
  );
}

/** Un video de la librería, con su casilla. Uno sin terminar no se puede
 * elegir. */
export function TipImportItem({
  video,
}: {
  readonly video: TipImportVideoView;
}): ReactElement {
  const translate = useTranslate();
  const { id, title, status, thumbnailUrl } = video;
  const isPickable = status === "ready";
  return (
    <li data-import-video={status} className="min-w-0">
      <label
        className={`${CARD_STYLES} ${isPickable ? PICKABLE_STYLES : BLOCKED_STYLES}`}
      >
        {/* Casilla nativa: funciona con teclado y sin JavaScript. Va sobre la
            esquina de la miniatura; la tarjeta entera es la zona de toque. */}
        <span className="relative block">
          <Thumbnail url={thumbnailUrl} />
          <input
            type="checkbox"
            name={TIP_IMPORT_FIELD}
            value={id}
            disabled={!isPickable}
            className="absolute top-2 left-2 m-0 size-6 cursor-pointer accent-brand-night focus-visible:outline-none disabled:cursor-not-allowed"
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <span className={TITLE_STYLES}>
            {title ?? translate("panel.tips.import.untitled")}
          </span>
          <Facts {...video} />
          <Uploaded {...video} />
          {status === "ready" ? null : <Blocked status={status} />}
        </span>
      </label>
    </li>
  );
}
