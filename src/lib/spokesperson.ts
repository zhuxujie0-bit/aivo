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
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import path from "node:path";
import { synthesizeSpeechHeyGen } from "@/lib/heygen";
import {
  decodeFalQwenVoiceId,
  getFalQwenVoiceCloneStatus,
  isFalQwenVoiceId,
  submitFalQwenVoiceClone,
  synthesizeFalQwenSpeech,
  type VoiceCloneStatusResult,
} from "@/lib/fal-qwen-voice";
import { isPresetVoice } from "@/lib/tts-voices";
import { chatCompletionWithFallback } from "@/lib/llm";
import ffmpegPath from "ffmpeg-static";

// Configure once on import (every route that imports this gets a configured fal).
fal.config({ credentials: process.env.FAL_KEY });
export { fal };

// ── Confirmed fal model ids (verified live with FAL_KEY, 2026-06-17) ─────────
//
//  ✓ fal-ai/minimax/speech-02-hd  — preset-voice TTS, { audio: { url }, duration_ms }
//  ✓ fal-ai/wizper                — audio/video url → { text, languages, chunks }
//
// New voice clones use Fal Qwen. HeyGen TTS remains available only for existing
// saved HeyGen voice ids, so the migration does not invalidate old user assets.

export const FAL_TTS_MODEL = process.env.FAL_TTS_MODEL || "fal-ai/minimax/speech-02-hd";
export const FAL_ASR_MODEL = process.env.FAL_ASR_MODEL || "fal-ai/wizper";

// Qwen clone quality improves with a clean sample; keep a practical floor before
// sending billable provider work.
export const VOICE_CLONE_MIN_SECONDS = 10;

// ── Voice clone (Fal Qwen) ───────────────────────────────────────────────────

export interface VoiceCloneSubmitted {
  cloneId: string;
}

export async function submitVoiceClone(audioUrl: string): Promise<VoiceCloneSubmitted> {
  const cloneId = await submitFalQwenVoiceClone(audioUrl);
  return { cloneId };
}

export async function getVoiceCloneStatus(cloneId: string): Promise<VoiceCloneStatusResult> {
  return getFalQwenVoiceCloneStatus(cloneId);
}

// ── Voiceover language / translation ──────────────────────────────────────────
//
// Step 3 配音 lets the user pick a TARGET language. The spoken script must be
// translated into that language BEFORE TTS so the cloned/preset voice speaks it.
// The translation is a single cheap LLM hop (chatCompletionWithFallback, the same
// provider chain /api/rewrite-script uses) — no new cost tier; it's folded into
// the existing TTS_COST charge.

// Languages the voiceover may be translated INTO. Anything outside this list (and
// the no-translate aliases below) is rejected at the route to avoid arbitrary
// prompt injection into the translator.
export const VOICEOVER_LANGS = [
  "中文",
  "English",
  "日本語",
  "한국어",
  "Español",
  "Português",
] as const;
export type VoiceoverLang = (typeof VOICEOVER_LANGS)[number];

// Values that mean "keep the original text — do NOT translate". Absent / "" are
// handled by the empty-string check in `needsTranslation`. "中文" is BOTH an
// allowlisted value AND a no-translate alias (the source scripts are Chinese).
const NO_TRANSLATE_ALIASES = new Set<string>([
  "中文",
  "中文(原文)",
  "中文（原文）", // full-width paren tolerated; FE should send the half-width form
  "原文",
]);

/**
 * Does this targetLang require a translation pass? Absent / "" / a no-translate
 * alias → false (synthesize the original text, unchanged behavior).
 */
export function needsTranslation(targetLang?: string): boolean {
  const t = (targetLang || "").trim();
  if (!t) return false;
  return !NO_TRANSLATE_ALIASES.has(t);
}

/**
 * Is `targetLang` acceptable? Absent / "" / a no-translate alias / an
 * allowlisted language → true. Anything else → false (the route returns 400).
 */
export function isAllowedTargetLang(targetLang?: string): boolean {
  const t = (targetLang || "").trim();
  if (!t) return true;
  if (NO_TRANSLATE_ALIASES.has(t)) return true;
  return (VOICEOVER_LANGS as readonly string[]).includes(t);
}

/**
 * Translate a spoken voiceover script into `targetLang` via the LLM fallback
 * chain. Returns ONLY the translated spoken text (suitable to read aloud).
 *
 * Throws if the model returns nothing, or if it ran out of output budget
 * (finish_reason "length") — a truncated translation would otherwise be spoken
 * as a cut-off voiceover with no error. Callers refund the TTS charge on throw.
 *
 * NOTE: caller should gate this with `needsTranslation(targetLang)`; passing a
 * no-translate alias here would still ask the LLM to "translate 中文 into 中文".
 */
export async function translateScript(text: string, targetLang: string): Promise<string> {
  const system =
    `You are a translator for voiceover scripts. Translate the user's spoken ` +
    `script into ${targetLang}. Output ONLY the translated spoken text — natural, ` +
    `fluent, suitable to be read aloud. No quotes, no notes, no explanations, keep ` +
    `it the same meaning and roughly the same length.`;

  const response = await chatCompletionWithFallback({
    messages: [
      { role: "system", content: system },
      { role: "user", content: text },
    ],
    // Input is capped at 5000 chars; a max-length CJK script can translate to a
    // few thousand tokens. Size the cap so a worst-case input won't truncate, and
    // still guard finish_reason below in case it does.
    max_completion_tokens: 6000,
  });

  const choice = response.choices[0];
  const out = choice?.message?.content?.trim() ?? "";
  if (!out) {
    throw new Error("translation returned empty output");
  }
  if (choice?.finish_reason === "length") {
    // Truncated mid-script — refuse rather than speak a cut-off voiceover.
    throw new Error("translation was truncated (output token limit reached)");
  }
  return out;
}

// ── TTS ──────────────────────────────────────────────────────────────────────

export interface TtsResult {
  audioUrl: string;
  durationMs?: number;
}

const LEGACY_HEYGEN_VOICE_ID = /^[A-Za-z0-9 ()_一-龥-]{2,80}$/;

export function isValidSpokespersonVoiceId(id: string): boolean {
  if (isPresetVoice(id)) return true;
  if (isFalQwenVoiceId(id)) return decodeFalQwenVoiceId(id) !== null;
  return LEGACY_HEYGEN_VOICE_ID.test(id);
}

/**
 * Read `text` in `voiceId`. Returns a fal CDN audio url — stage 5
 * (/api/generate-video) SSRF-guards audio to fal hosts, so HeyGen output is
 * re-hosted to fal.storage before returning.
 *
 * Provider routing by voice-id type:
 *   - MiniMax preset id → fal/MiniMax TTS.
 *   - fal-qwen handle   → fal/Qwen cloned-voice TTS.
 *   - historical id    → legacy HeyGen TTS, then re-host to fal.
 */
export async function synthesizeSpeech(
  text: string,
  voiceId: string,
  speed = 1.0,
): Promise<TtsResult> {
  const clampedSpeed = Math.min(2, Math.max(0.5, Number(speed) || 1));

  if (isPresetVoice(voiceId)) {
    const res = (await fal.subscribe(FAL_TTS_MODEL, {
      input: {
        text,
        voice_setting: { voice_id: voiceId, speed: clampedSpeed },
      },
      logs: false,
    })) as { data?: { audio?: { url?: string }; duration_ms?: number } };

    const audioUrl = res?.data?.audio?.url;
    if (!audioUrl) throw new Error("tts returned no audio url");
    return { audioUrl, durationMs: res?.data?.duration_ms };
  }

  if (isFalQwenVoiceId(voiceId)) {
    const qwen = await synthesizeFalQwenSpeech(text, voiceId);
    return clampedSpeed === 1
      ? qwen
      : adjustAudioSpeed(qwen.audioUrl, clampedSpeed, qwen.durationMs);
  }

  const legacy = await synthesizeSpeechHeyGen(text, voiceId, clampedSpeed);
  return {
    audioUrl: await rehostAudioToFal(legacy.audioUrl),
    durationMs: legacy.durationMs,
  };
}

// Download an (external) audio url and re-upload to fal.storage, returning the
// fal CDN url. Used to bring HeyGen-hosted TTS output onto a fal host so the
// avatar/lipsync route's SSRF allowlist accepts it.
async function rehostAudioToFal(audioUrl: string): Promise<string> {
  const res = await fetch(audioUrl);
  if (!res.ok) throw new Error(`re-host audio failed: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const type = res.headers.get("content-type") || "audio/mpeg";
  return await fal.storage.upload(new Blob([bytes], { type }));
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
// Local/dev can use the bundled ffmpeg-static binary; production can still gate
// the path with SPOKESPERSON_FFMPEG when the host shouldn't allow extraction.
export const FFMPEG_ENABLED = process.env.SPOKESPERSON_FFMPEG !== "0";

function resolveFfmpegBinary(): string {
  const candidates = [
    ffmpegPath as unknown as string,
    path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].filter((p): p is string => typeof p === "string" && p.length > 0);
  for (const c of candidates) {
    try { if (existsSync(c)) return c; } catch { /* keep trying */ }
  }
  return "ffmpeg";
}

const FFMPEG_BIN = resolveFfmpegBinary();

export class FfmpegUnavailableError extends Error {
  constructor() {
    super("ffmpeg_unavailable");
    this.name = "FfmpegUnavailableError";
  }
}

async function adjustAudioSpeed(
  audioUrl: string,
  speed: number,
  originalDurationMs?: number,
): Promise<TtsResult> {
  if (!FFMPEG_ENABLED) throw new FfmpegUnavailableError();
  const response = await fetch(audioUrl);
  if (!response.ok) {
    throw new Error(`download qwen tts audio failed: HTTP ${response.status}`);
  }

  const dir = await mkdtemp(join(tmpdir(), "qwen-tts-speed-"));
  const input = join(dir, "input");
  const output = join(dir, "output.mp3");
  try {
    await writeFile(input, Buffer.from(await response.arrayBuffer()));
    await new Promise<void>((resolve, reject) => {
      const ff = spawn(
        FFMPEG_BIN,
        ["-y", "-i", input, "-filter:a", `atempo=${speed}`, "-vn", "-f", "mp3", output],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      let stderr = "";
      ff.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      ff.on("error", (error: NodeJS.ErrnoException) => {
        reject(error.code === "ENOENT" ? new FfmpegUnavailableError() : error);
      });
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg atempo failed (${code}): ${stderr.slice(-400)}`));
      });
    });
    const outputBytes = await readFile(output);
    const uploaded = await fal.storage.upload(
      new Blob([new Uint8Array(outputBytes)], { type: "audio/mpeg" }),
    );
    return {
      audioUrl: uploaded,
      durationMs: originalDurationMs
        ? Math.round(originalDurationMs / speed)
        : undefined,
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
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
        FFMPEG_BIN,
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
