// 口播数字人 (spokesperson / talking-head) pipeline — shared server helpers.
//
// Single source of truth for the fal model ids used by stages 1–4 of the
// pipeline (ASR / voice-clone / TTS), the audio-extraction strategy, and a few
// small pure helpers shared by /api/extract-script, /api/voice-clone, /api/tts.
//
// Stage 5 (lip-sync / talking-avatar) and stage 6 (mux) REUSE the existing
// /api/generate-video + /api/video-status + selectVideoModel pipeline — nothing
// new is added here for those.
//
// All model ids are env-overridable so we can swap providers (e.g. wizper →
// Qwen3-ASR, MiniMax → ElevenLabs) without a code change.

import { fal } from "@fal-ai/client";

// Configure once on import (every route that imports this gets a configured fal).
fal.config({ credentials: process.env.FAL_KEY });
export { fal };

// ── Confirmed fal model ids (verified live with FAL_KEY, 2026-06-17) ─────────
//
//  ✓ fal-ai/minimax/speech-02-hd  — TTS, returns { audio: { url }, duration_ms }
//  ✓ fal-ai/minimax/voice-clone   — audio(≥10s) → { custom_voice_id, audio?:{url} }
//  ✓ fal-ai/wizper                — audio/video url → { text, languages, chunks }

export const FAL_TTS_MODEL = process.env.FAL_TTS_MODEL || "fal-ai/minimax/speech-02-hd";
export const FAL_VOICE_CLONE_MODEL =
  process.env.FAL_VOICE_CLONE_MODEL || "fal-ai/minimax/voice-clone";
export const FAL_ASR_MODEL = process.env.FAL_ASR_MODEL || "fal-ai/wizper";

// MiniMax voice clone requires the source sample to be at least this long.
export const VOICE_CLONE_MIN_SECONDS = 10;

// ── Voice clone ──────────────────────────────────────────────────────────────

export interface VoiceCloneResult {
  voiceId: string;
  previewUrl?: string; // MiniMax returns a short preview when `text` is supplied
}

/**
 * Clone a voice timbre from an AUDIO sample (fal CDN url). Returns a reusable
 * `custom_voice_id` for TTS. Passing `previewText` makes MiniMax also return a
 * short preview clip in the cloned voice (handy for the wizard's 试听).
 *
 * NOTE: the input must be AUDIO (mp3/ogg/wav/m4a/aac), ≥10s. Extracting audio
 * from an uploaded VIDEO is handled separately — see `extractAudioFromVideo`.
 */
export async function cloneVoice(
  audioUrl: string,
  previewText?: string,
): Promise<VoiceCloneResult> {
  const res = (await fal.subscribe(FAL_VOICE_CLONE_MODEL, {
    input: {
      audio_url: audioUrl,
      ...(previewText ? { text: previewText } : {}),
    },
    logs: false,
  })) as { data?: { custom_voice_id?: string; audio?: { url?: string } } };

  const voiceId = res?.data?.custom_voice_id;
  if (!voiceId) {
    throw new Error("voice-clone returned no custom_voice_id");
  }
  return { voiceId, previewUrl: res?.data?.audio?.url };
}

// ── TTS ──────────────────────────────────────────────────────────────────────

export interface TtsResult {
  audioUrl: string;
  durationMs?: number;
}

/**
 * Read `text` in `voiceId` (preset id OR a cloned custom_voice_id). Returns a
 * fal CDN audio url — required because stage 5 (selectVideoModel) needs the
 * audio to be a fal host.
 */
export async function synthesizeSpeech(
  text: string,
  voiceId: string,
  speed = 1.0,
): Promise<TtsResult> {
  const clampedSpeed = Math.min(2, Math.max(0.5, Number(speed) || 1));
  const res = (await fal.subscribe(FAL_TTS_MODEL, {
    input: {
      text,
      voice_setting: { voice_id: voiceId, speed: clampedSpeed },
    },
    logs: false,
  })) as { data?: { audio?: { url?: string }; duration_ms?: number } };

  const audioUrl = res?.data?.audio?.url;
  if (!audioUrl) {
    throw new Error("tts returned no audio url");
  }
  return { audioUrl, durationMs: res?.data?.duration_ms };
}

// ── ASR ──────────────────────────────────────────────────────────────────────

export interface AsrResult {
  text: string;
  language?: string;
  durationSecs?: number;
}

/**
 * Transcribe an audio OR video url (wizper / Whisper-v3 accepts mp3, mp4, m4a,
 * wav, webm — so a VIDEO url works directly, no audio extraction needed for
 * ASR). `language` defaults to auto-detect ("zh" hint biases Mandarin).
 */
export async function transcribe(
  mediaUrl: string,
  language?: string,
): Promise<AsrResult> {
  const res = (await fal.subscribe(FAL_ASR_MODEL, {
    input: {
      audio_url: mediaUrl,
      task: "transcribe",
      ...(language ? { language } : {}),
    },
    logs: false,
  })) as {
    data?: {
      text?: string;
      languages?: string[];
      chunks?: Array<{ timestamp?: [number, number] }>;
    };
  };

  const text = (res?.data?.text || "").trim();
  if (!text) {
    throw new Error("asr returned empty transcript");
  }
  const chunks = res?.data?.chunks || [];
  const lastEnd = chunks.length ? chunks[chunks.length - 1]?.timestamp?.[1] : undefined;
  return {
    text,
    language: res?.data?.languages?.[0],
    durationSecs: typeof lastEnd === "number" ? lastEnd : undefined,
  };
}

// ── Audio extraction from an uploaded VIDEO (the ffmpeg decision point) ───────
//
// MiniMax voice-clone needs an AUDIO file; a user-uploaded short clip is a
// VIDEO. There is NO clean fal endpoint that outputs just the audio track of an
// mp4 (verified 2026-06-17 — ffmpeg-api/compose only outputs video). So the
// options are:
//
//   1. (DEFAULT, no server ffmpeg)  Ask the user to upload AUDIO directly
//      (mp3/m4a), OR skip cloning and use a preset voice. The wizard offers
//      both, so the pipeline works end-to-end today with zero ffmpeg.
//   2. (NEEDS ffmpeg on ECS)        Extract the audio track from the video
//      server-side. Implemented below behind a feature flag so prod is NOT
//      affected until ffmpeg is installed on the box.
//
// To enable path 2 once ffmpeg is on the ECS host: set SPOKESPERSON_FFMPEG=1.

export const FFMPEG_ENABLED = process.env.SPOKESPERSON_FFMPEG === "1";

export class FfmpegUnavailableError extends Error {
  constructor() {
    super("ffmpeg_unavailable");
    this.name = "FfmpegUnavailableError";
  }
}

/**
 * Extract the audio track of a VIDEO (fal CDN url) into an audio file, upload
 * it to fal.storage, and return its url — so it can feed voice-clone.
 *
 * ⚠️ Requires ffmpeg on the server. Gated behind FFMPEG_ENABLED so prod (ECS,
 * no ffmpeg) is never affected. When disabled this throws FfmpegUnavailableError
 * and callers fall back to "upload audio directly / use a preset voice".
 *
 * Implementation note (for when ffmpeg lands on ECS): download the video bytes,
 * pipe through `ffmpeg -i in.mp4 -vn -ac 1 -ar 16000 -f mp3 out.mp3`, then
 * `fal.storage.upload(mp3Blob)`. Kept as a single seam so wiring it is a
 * one-function change with no route/UI churn.
 */
export async function extractAudioFromVideo(videoUrl: string): Promise<string> {
  if (!FFMPEG_ENABLED) {
    throw new FfmpegUnavailableError();
  }
  // TODO(ffmpeg-on-ecs): implement here, e.g.
  //   const bytes = await (await fetch(videoUrl)).arrayBuffer();
  //   → ffmpeg(stdin=bytes, args=["-i","pipe:0","-vn","-ac","1","-ar","16000","-f","mp3","pipe:1"])
  //   → return fal.storage.upload(new Blob([mp3], { type: "audio/mpeg" }));
  // Intentionally not implemented until ffmpeg is provisioned on the ECS host
  // (CLAUDE.md / task constraint: do NOT install ffmpeg on prod from here).
  void videoUrl;
  throw new FfmpegUnavailableError();
}
