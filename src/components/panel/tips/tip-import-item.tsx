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

const THUMBNAIL_WIDTH = 72;
const THUMBNAIL_HEIGHT = 96;
const THUMBNAIL_STYLES = "h-24 w-[72px] shrink-0 rounded-control";

const NOT_PICKABLE_KEYS: Readonly<
  Record<Exclude<TipImportVideoView["status"], "ready">, MessageKey>
> = {
  processing: "panel.tips.import.processing",
  failed: "panel.tips.import.failed",
};

const CARD_STYLES =
  "flex min-w-0 items-start gap-3 rounded-card border-2 bg-surface-light p-4 md:gap-4 md:p-5";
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
      className={`bg-brand-indigo object-cover ${THUMBNAIL_STYLES}`}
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
    <span className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] leading-[1.5]">
      {facts.map(({ label, value }) => (
        <span key={label} className="flex gap-1">
          <span className="text-ink-subtle">{label}:</span>
          <span className="font-bold">{value}</span>
        </span>
      ))}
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
    <li data-import-video={status}>
      <label
        className={`${CARD_STYLES} ${isPickable ? PICKABLE_STYLES : BLOCKED_STYLES}`}
      >
        {/* Casilla nativa: funciona con teclado y sin JavaScript. Va a la
            mitad de la miniatura, mida lo que mida la tarjeta. */}
        <input
          type="checkbox"
          name={TIP_IMPORT_FIELD}
          value={id}
          disabled={!isPickable}
          className="mx-0 mt-[38px] mb-0 size-5 shrink-0 cursor-pointer accent-brand-night focus-visible:outline-none disabled:cursor-not-allowed"
        />
        <Thumbnail url={thumbnailUrl} />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <span className="max-w-full text-[17px] leading-[24px] font-bold [overflow-wrap:anywhere]">
            {title ?? translate("panel.tips.import.untitled")}
          </span>
          <Facts {...video} />
          {status === "ready" ? null : <Blocked status={status} />}
        </span>
      </label>
    </li>
  );
}
