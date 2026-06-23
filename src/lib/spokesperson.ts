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
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
  // 1) 下载视频字节。videoUrl 是已通过 SSRF 白名单（isAllowedImageHost）的 fal CDN https 链接。
  const res = await fetch(videoUrl);
  if (!res.ok) throw new Error(`下载视频失败: HTTP ${res.status}`);
  const videoBytes = Buffer.from(await res.arrayBuffer());

  // 2) ffmpeg 抽音轨为单声道 16k mp3（声音克隆/ASR 足够，也更小）。mp4 的 moov 可能在文件尾，
  //    管道输入不可 seek 容易失败，故先落临时文件再处理，最稳。
  const mp3 = await ffmpegExtractAudio(videoBytes);

  // 3) 上传到 fal.storage，返回 voice-clone 可直接消费的 https 链接。
  return await fal.storage.upload(new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }));
}

// 调系统 ffmpeg 把视频抽成 mp3。ffmpeg 未安装（ENOENT）→ 抛 FfmpegUnavailableError，
// 让 /api/voice-clone 回到「请直接上传音频/用预置音色」的 422 提示（与未启用时表现一致，
// 不会变成 500）。临时文件用完即删。
async function ffmpegExtractAudio(input: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "voiceclone-"));
  const inPath = join(dir, "in");
  const outPath = join(dir, "out.mp3");
  try {
    await writeFile(inPath, input);
    await new Promise<void>((resolve, reject) => {
      const ff = spawn(
        "ffmpeg",
        ["-y", "-i", inPath, "-vn", "-ac", "1", "-ar", "16000", "-f", "mp3", outPath],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      let err = "";
      ff.stderr.on("data", (d) => {
        err += d.toString();
      });
      ff.on("error", (e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") reject(new FfmpegUnavailableError()); // ffmpeg 不在 PATH
        else reject(new Error(`ffmpeg 启动失败: ${e.message}`));
      });
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg 退出码 ${code}: ${err.slice(-400)}`));
      });
    });
    const mp3 = await readFile(outPath);
    if (!mp3.length) throw new Error("ffmpeg 抽取的音频为空（视频可能没有音轨）");
    return mp3;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
