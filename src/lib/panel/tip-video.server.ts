import type {
  TipFieldError,
  TipVideoDetails,
  TipVideoView,
} from "../admin/tip-editor";
import { openBunnyStream } from "../bunny/open-bunny-stream.server";
import type { BunnyVideo, VideoLookup } from "../bunny/stream";
import { serverEnv } from "../env.server";
import type { TipRecord } from "./tip-record.server";

// El video de un tip según Bunny. No hay avisos de Bunny: se le pregunta al
// abrir el editor y al publicar (decisión 3 del PRD de W4).

type StoredVideo = Pick<
  TipRecord,
  "bunny_video_id" | "orientation" | "duration_seconds" | "thumbnail_url"
>;

/** Lo que dice Bunny, o `null` si no respondió. */
async function askBunny(videoId: string): Promise<VideoLookup | null> {
  const result = await openBunnyStream(serverEnv).getVideo(videoId);
  if (result.ok) return result.value;
  console.error(result.error.detail);
  return null;
}

/** Lo que se sabe de un video. Mientras procesa, Bunny reporta una duración
 * de cero y una orientación que todavía no conoce. */
export function describeVideo(video: BunnyVideo): TipVideoDetails {
  const isMeasured = video.durationSeconds > 0;
  return {
    durationSeconds: isMeasured ? video.durationSeconds : null,
    orientation: isMeasured ? video.orientation : null,
    thumbnailUrl: video.thumbnailUrl,
  };
}

export async function readTipVideo(tip: StoredVideo): Promise<TipVideoView> {
  if (tip.bunny_video_id === null) return { kind: "none" };
  const lookup = await askBunny(tip.bunny_video_id);
  if (lookup === null) {
    return {
      kind: "unavailable",
      details: {
        durationSeconds: tip.duration_seconds,
        orientation: tip.orientation,
        thumbnailUrl: tip.thumbnail_url,
      },
    };
  }
  if (!lookup.found) return { kind: "gone" };
  return {
    kind: "found",
    status: lookup.video.status,
    details: describeVideo(lookup.video),
  };
}

/** Un video que ya quedó listo según lo guardado: Bunny solo entrega la
 * duración y la miniatura cuando termina. Al publicar se le pregunta de
 * nuevo. */
export function hasReadyVideo({
  bunny_video_id,
  duration_seconds,
  thumbnail_url,
}: Omit<StoredVideo, "orientation">): boolean {
  return (
    bunny_video_id !== null &&
    (duration_seconds ?? 0) > 0 &&
    thumbnail_url !== null
  );
}

/** Los datos que `save_tip` guarda al publicar. */
export type VerifiedVideo = {
  bunny_video_id: string;
  orientation: string;
  duration_seconds: number;
  thumbnail_url: string;
};

/** Los errores que son del video. */
export type VideoError = Extract<TipFieldError, `video${string}`>;

export type VideoCheck =
  { readonly video: VerifiedVideo } | { readonly error: VideoError };

/** Solo un video que Bunny confirma como listo deja publicar o programar. */
export async function checkVideoForPublish({
  bunny_video_id: videoId,
}: StoredVideo): Promise<VideoCheck> {
  if (videoId === null) return { error: "videoMissing" };
  const lookup = await askBunny(videoId);
  if (lookup === null) return { error: "videoUnavailable" };
  if (!lookup.found) return { error: "videoGone" };
  const { status, durationSeconds, orientation, thumbnailUrl } = lookup.video;
  if (status === "failed") return { error: "videoFailed" };
  // Sin duración o sin miniatura Bunny todavía no termina.
  if (status !== "ready" || durationSeconds <= 0 || thumbnailUrl === null) {
    return { error: "videoProcessing" };
  }
  return {
    video: {
      bunny_video_id: videoId,
      orientation,
      duration_seconds: durationSeconds,
      thumbnail_url: thumbnailUrl,
    },
  };
}
