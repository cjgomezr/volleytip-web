import type { ReactElement } from "react";

import {
  TIP_ORIENTATION_NAME_KEYS,
  TIP_VIDEO_STATUS_KEYS,
  type TipVideoDetails,
  type TipVideoView,
} from "~/lib/admin/tip-editor";
import { formatDuration } from "~/lib/i18n/format";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";

import { FieldErrorIcon } from "../../field-error-icon";
import { CARD_STYLES, CARD_TITLE_STYLES } from "../messages/message-styles";

const ERROR_ID = "tip-video-error";
const UNKNOWN_DETAILS: TipVideoDetails = {
  durationSeconds: null,
  orientation: null,
  thumbnailUrl: null,
};
// Las medidas de la miniatura según la orientación; sin saberla, vertical.
const THUMBNAIL_SIZES = {
  vertical: { width: 90, height: 160, styles: "h-40 w-[90px]" },
  horizontal: { width: 160, height: 90, styles: "h-[90px] w-40" },
} as const;

function readNoticeKey({ kind }: TipVideoView): MessageKey | null {
  if (kind === "gone") return "panel.tips.editor.video.goneNotice";
  return kind === "unavailable"
    ? "panel.tips.editor.video.unavailableNotice"
    : null;
}

function Thumbnail({
  thumbnailUrl,
  orientation,
}: TipVideoDetails): ReactElement {
  const translate = useTranslate();
  const { width, height, styles } = THUMBNAIL_SIZES[orientation ?? "vertical"];
  if (thumbnailUrl === null) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center rounded-control bg-line-light p-2 text-center text-[12px] leading-[1.3] font-bold text-ink-subtle ${styles}`}
      >
        {translate("panel.tips.editor.video.noThumbnail")}
      </span>
    );
  }
  return (
    <img
      src={thumbnailUrl}
      alt={translate("panel.tips.editor.video.thumbnail")}
      width={width}
      height={height}
      className={`shrink-0 rounded-control bg-brand-indigo object-cover ${styles}`}
    />
  );
}

function VideoFacts({
  video,
  details: { durationSeconds, orientation },
}: {
  readonly video: TipVideoView;
  readonly details: TipVideoDetails;
}): ReactElement {
  const translate = useTranslate();
  const unknown = translate("panel.tips.editor.video.unknown");
  const facts = [
    {
      label: translate("panel.tips.editor.video.status"),
      value: translate(
        TIP_VIDEO_STATUS_KEYS[
          video.kind === "found" ? video.status : video.kind
        ],
      ),
    },
    {
      label: translate("panel.tips.editor.video.duration"),
      value:
        durationSeconds === null ? unknown : formatDuration(durationSeconds),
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
    <dl className="m-0 flex min-w-0 flex-col gap-2 text-[14px] leading-[1.5]">
      {facts.map(({ label, value }) => (
        <div key={label} className="flex flex-wrap gap-x-1">
          <dt className="text-ink-subtle">{label}:</dt>
          <dd className="m-0 font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** El video del tip según Bunny: miniatura, duración, orientación y estado.
 * Aquí se marca el video que falta para publicar. */
export function TipVideoCard({
  video,
  error,
}: {
  readonly video: TipVideoView;
  readonly error: string | undefined;
}): ReactElement {
  const translate = useTranslate();
  const details = "details" in video ? video.details : UNKNOWN_DETAILS;
  const noticeKey = readNoticeKey(video);
  return (
    <section
      aria-labelledby="tip-video-title"
      aria-describedby={error === undefined ? undefined : ERROR_ID}
      data-tip-video={video.kind === "found" ? video.status : video.kind}
      // Recibe el foco cuando es lo primero que hay que corregir.
      data-invalid={error === undefined ? undefined : "true"}
      tabIndex={error === undefined ? undefined : -1}
      className={`flex flex-col gap-3 ${CARD_STYLES} ${error === undefined ? "" : "border-2 border-brand-red-deep focus:outline-brand-night"}`}
    >
      <h2 id="tip-video-title" className={CARD_TITLE_STYLES}>
        {translate("panel.tips.editor.video")}
      </h2>
      <div className="flex flex-wrap items-start gap-4">
        <Thumbnail {...details} />
        <VideoFacts video={video} details={details} />
      </div>
      {noticeKey === null ? null : (
        <p className="m-0 flex items-start gap-2 text-[14px] leading-[1.5] font-semibold">
          <span aria-hidden="true">⚠</span>
          {translate(noticeKey)}
        </p>
      )}
      {error === undefined ? null : (
        <p
          id={ERROR_ID}
          className="m-0 flex items-start gap-2 text-[14px] leading-[1.5] font-semibold text-brand-red-deep"
        >
          <FieldErrorIcon />
          {error}
        </p>
      )}
    </section>
  );
}
