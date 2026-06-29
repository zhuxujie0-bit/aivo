// Pure helpers for the multi-modal chat-box video path.
// Mirrors the routing precedence + 算力 cost table from
// `.team/contracts/chatbox-multimodal-video.md` so the UI can show the right
// label / cost / ETA BEFORE submitting to POST /api/generate-video.
//
// Keep this in lockstep with the backend's `selectVideoModel` + `COMPUTE_COST`.

export type UploadKind = "image" | "audio" | "video";

export interface UploadedFile {
  id: string;
  url: string | null; // null while still uploading
  kind: UploadKind;
  mime: string;
  name: string;
  preview: string; // object URL (or remote url) for the thumbnail
  uploading: boolean;
}

export type VideoRouteKind =
  | "lipsync"
  | "talkingAvatar"
  | "firstLastFrame"
  | "imageToVideo"
  | "textToVideo";

export interface VideoRoute {
  kind: VideoRouteKind;
  /** Whether this path needs the NEW /api/generate-video endpoint (multi-modal). */
  useGenerateVideo: boolean;
  label: string; // short Chinese label shown on the 视频 mode badge
  cost: number; // 算力, matches the contract per-path table
  etaLabel: string; // rough wall-clock estimate
}

// Upload caps (mirror Flyelep + the contract). Audio is capped at 1 because the
// 口播 / lipsync paths each take a single audio track.
export const UPLOAD_CAPS: Record<UploadKind, number> = {
  image: 7,
  video: 3,
  audio: 1,
};

export const CAP_TOAST: Record<UploadKind, string> = {
  image: "最多上传 7 张图片",
  video: "最多上传 3 个视频",
  audio: "最多上传 1 个音频",
};

/**
 * Given the current multi-modal inputs in 视频生成 mode, decide which path the
 * backend will route to (precedence matches the contract: video+audio →
 * image+audio → ≥2 img → 1 img → text), the 算力 cost, and a label/ETA.
 *
 * `hasReadyImages` counts uploaded images that already have a fal url.
 */
/** Wall-clock ETA string for a given video duration (seconds). */
function videoEta(durationS: number): string {
  if (durationS <= 5) return "约 30 秒";
  if (durationS <= 10) return "约 1 分钟";
  if (durationS <= 20) return "约 1-2 分钟";
  if (durationS <= 40) return "约 2-4 分钟";
  return "约 4-8 分钟";
}

export function deriveVideoRoute(opts: {
  imageCount: number;
  hasAudio: boolean;
  hasVideo: boolean;
  duration?: number; // video duration in seconds, for ETA
}): VideoRoute {
  const { imageCount, hasAudio, hasVideo, duration = 10 } = opts;

  if (hasVideo && hasAudio) {
    return {
      kind: "lipsync",
      useGenerateVideo: true,
      label: "视频配音 · 对口型",
      cost: 45,
      etaLabel: "约 1-2 分钟",
    };
  }
  if (imageCount >= 1 && hasAudio) {
    // 330 算力/分钟，按实际输出时长计费
    const avatarCost = Math.max(55, Math.ceil(330 * duration / 60 / 5) * 5);
    return {
      kind: "talkingAvatar",
      useGenerateVideo: true,
      label: "数字人口播",
      cost: avatarCost,
      etaLabel: videoEta(duration),
    };
  }
  if (imageCount >= 2) {
    return {
      kind: "firstLastFrame",
      useGenerateVideo: true,
      label: "首尾帧 · 多图运镜",
      cost: 50,
      etaLabel: "约 1-2 分钟",
    };
  }
  // 1 image (no audio) or text-only → the existing veo3/seeddance flow still
  // owns this path, so useGenerateVideo stays false and the page keeps its
  // current single-image behaviour untouched.
  if (imageCount === 1) {
    return {
      kind: "imageToVideo",
      useGenerateVideo: false,
      label: "图生视频",
      cost: 40,
      etaLabel: videoEta(duration),
    };
  }
  return {
    kind: "textToVideo",
    useGenerateVideo: false,
    label: "文生视频",
    cost: 40,
    etaLabel: videoEta(duration),
  };
}
