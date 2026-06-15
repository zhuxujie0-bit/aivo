// Shared helpers for the chat-box multi-modal video pipeline.
// Single source of truth for:
//   - media-kind detection from MIME type
//   - type/size validation for uploads
//   - host-allowlist reuse (re-exported from url-allowlist)
//   - input → fal model routing (`selectVideoModel`)
//
// Used by BOTH /api/upload, /api/generate-video, and the published contract,
// so the routing table never drifts between code and docs.

import { isAllowedImageHost } from "@/lib/url-allowlist";

// Re-export so callers in this domain only need one import.
export { isAllowedImageHost };

export type MediaKind = "image" | "audio" | "video";

// Size caps (bytes). Images are re-encoded to JPEG by sharp so we allow more
// headroom; audio/video are passed through to fal.storage untouched.
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * Detect the high-level media kind from a MIME type.
 * Returns null for anything that isn't an image / audio / video type.
 */
export function detectMediaKind(mime: string | undefined | null): MediaKind | null {
  if (!mime) return null;
  const m = mime.toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("video/")) return "video";
  return null;
}

export interface MediaValidation {
  ok: boolean;
  kind?: MediaKind;
  error?: string;
}

/**
 * Validate a file's MIME type and byte size against the per-kind caps.
 * Used by /api/upload before handing audio/video to fal.storage.
 */
export function validateMedia(mime: string | undefined | null, size: number): MediaValidation {
  const kind = detectMediaKind(mime);
  if (!kind) {
    return { ok: false, error: `Unsupported media type: ${mime || "unknown"}` };
  }
  const cap =
    kind === "image" ? MAX_IMAGE_BYTES : kind === "audio" ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
  if (size > cap) {
    return {
      ok: false,
      kind,
      error: `${kind} too large: ${size} bytes (max ${cap})`,
    };
  }
  return { ok: true, kind };
}

// ---------------------------------------------------------------------------
// Input → fal model routing
// ---------------------------------------------------------------------------

// Talking-avatar (口播) model id is env-configurable because the exact Hedra
// fal id wasn't 100% verifiable at build time. Default to hedra/character-3,
// documented fallback fal-ai/hunyuan-avatar.
export const TALKING_AVATAR_MODEL =
  process.env.FAL_TALKING_AVATAR_MODEL || "fal-ai/hedra/character-3";
export const TALKING_AVATAR_FALLBACK_MODEL = "fal-ai/hunyuan-avatar";

export const VIDEO_MODELS = {
  LIPSYNC: "fal-ai/sync-lipsync/v2/pro",
  TALKING_AVATAR: TALKING_AVATAR_MODEL,
  FIRST_LAST_FRAME: "fal-ai/veo3.1/fast/first-last-frame-to-video",
  KLING_ELEMENTS: "fal-ai/kling-video/v1.6/standard/elements",
  IMAGE_TO_VIDEO: "fal-ai/veo3.1/image-to-video",
  TEXT_TO_VIDEO: "fal-ai/veo3.1",
} as const;

// 算力 (compute-credit) cost per generation path.
export const COMPUTE_COST = {
  lipsync: 45,
  talkingAvatar: 55,
  firstLastFrame: 50,
  imageToVideo: 40,
  textToVideo: 40,
} as const;

export type VideoPath =
  | "lipsync"
  | "talkingAvatar"
  | "firstLastFrame"
  | "klingElements"
  | "imageToVideo"
  | "textToVideo";

export interface SelectVideoModelArgs {
  prompt?: string;
  images?: string[]; // ordered fal CDN urls
  audioUrl?: string;
  videoUrl?: string;
  model?: string; // 'auto' | explicit fal id | 'kling-elements'
  ratio?: string;
  duration?: number; // seconds
}

export interface SelectedVideoModel {
  model: string; // fal model id to submit to
  fallbackModel?: string; // optional defensive fallback (talking avatar)
  kind: VideoPath;
  cost: number; // 算力
  buildInput: () => Record<string, unknown>;
}

// Veo 3 only supports 16:9 and 9:16.
const RATIO_TO_VEO: Record<string, string> = {
  "16:9": "16:9",
  "9:16": "9:16",
  "1:1": "9:16",
  "4:3": "16:9",
  "3:4": "9:16",
  "21:9": "16:9",
  "智能比例": "9:16",
};

function veoAspect(ratio?: string): string {
  return (ratio && RATIO_TO_VEO[ratio]) || "9:16";
}

// Veo 3 durations are discrete: 4s, 6s, 8s. Default 5s → "6s" bucket? No —
// keep under the 60s Vercel cap by defaulting short. We map ≤4→4s, ≤6→6s, else 8s.
function veoDuration(seconds: number): "4s" | "6s" | "8s" {
  if (seconds <= 4) return "4s";
  if (seconds <= 6) return "6s";
  return "8s";
}

/**
 * Route a multi-modal chat-box request to the correct fal model and build its
 * input payload. This is the single source of truth for the routing table:
 *
 * | Inputs                                  | fal model                                      |
 * |-----------------------------------------|------------------------------------------------|
 * | videoUrl + audioUrl (re-voice/lipsync)  | fal-ai/sync-lipsync/v2/pro                      |
 * | 1 image + audioUrl (口播 talking avatar) | env FAL_TALKING_AVATAR_MODEL (hedra/character-3)|
 * | ≥2 images, no audio (default)           | fal-ai/veo3.1/fast/first-last-frame-to-video   |
 * | ≥2 images + model:'kling-elements'      | fal-ai/kling-video/v1.6/standard/elements      |
 * | 1 image, no audio                       | fal-ai/veo3.1/image-to-video                   |
 * | 0 images, prompt only                   | fal-ai/veo3.1                                  |
 */
export function selectVideoModel(args: SelectVideoModelArgs): SelectedVideoModel {
  const prompt = (args.prompt || "").slice(0, 4000);
  const images = (args.images || []).filter(Boolean);
  const audioUrl = args.audioUrl || undefined;
  const videoUrl = args.videoUrl || undefined;
  const requested = (args.model || "auto").trim();
  const duration = typeof args.duration === "number" && args.duration > 0 ? args.duration : 5;
  const aspect = veoAspect(args.ratio);
  const resolution = "720p";

  const imageCount = images.length;
  const hasAudio = !!audioUrl;
  const hasVideo = !!videoUrl;

  // 1. video + audio → lipsync / re-voice
  if (hasVideo && hasAudio) {
    return {
      model: VIDEO_MODELS.LIPSYNC,
      kind: "lipsync",
      cost: COMPUTE_COST.lipsync,
      buildInput: () => ({
        video_url: videoUrl,
        audio_url: audioUrl,
        sync_mode: "cut_off",
      }),
    };
  }

  // 2. 1 image + audio → 口播 talking avatar
  if (imageCount >= 1 && hasAudio) {
    return {
      model: VIDEO_MODELS.TALKING_AVATAR,
      fallbackModel: TALKING_AVATAR_FALLBACK_MODEL,
      kind: "talkingAvatar",
      cost: COMPUTE_COST.talkingAvatar,
      buildInput: () => ({
        image_url: images[0],
        audio_url: audioUrl,
        ...(prompt ? { prompt } : {}),
      }),
    };
  }

  // 3. ≥2 images + explicit kling-elements
  if (imageCount >= 2 && requested === "kling-elements") {
    return {
      model: VIDEO_MODELS.KLING_ELEMENTS,
      kind: "klingElements",
      cost: COMPUTE_COST.firstLastFrame,
      buildInput: () => ({
        input_image_urls: images.slice(0, 4),
        ...(prompt ? { prompt } : {}),
        aspect_ratio: aspect,
        duration: duration <= 5 ? "5" : "10",
      }),
    };
  }

  // 4. ≥2 images, no audio → first-last-frame
  if (imageCount >= 2) {
    return {
      model: VIDEO_MODELS.FIRST_LAST_FRAME,
      kind: "firstLastFrame",
      cost: COMPUTE_COST.firstLastFrame,
      buildInput: () => ({
        ...(prompt ? { prompt } : {}),
        first_frame_url: images[0],
        last_frame_url: images[images.length - 1],
        aspect_ratio: aspect,
        duration: veoDuration(duration),
        resolution,
        generate_audio: true,
      }),
    };
  }

  // 5. 1 image, no audio → image-to-video
  if (imageCount === 1) {
    return {
      model: VIDEO_MODELS.IMAGE_TO_VIDEO,
      kind: "imageToVideo",
      cost: COMPUTE_COST.imageToVideo,
      buildInput: () => ({
        prompt,
        image_url: images[0],
        aspect_ratio: aspect,
        duration: veoDuration(duration),
        resolution,
        generate_audio: true,
      }),
    };
  }

  // 6. 0 images, prompt only → text-to-video
  return {
    model: VIDEO_MODELS.TEXT_TO_VIDEO,
    kind: "textToVideo",
    cost: COMPUTE_COST.textToVideo,
    buildInput: () => ({
      prompt,
      aspect_ratio: aspect,
      duration: veoDuration(duration),
      resolution,
      generate_audio: true,
    }),
  };
}
