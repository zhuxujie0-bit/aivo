// HeyGen REST client — 口播数字人 (talking-avatar) generation, replacing fal on
// the two avatar paths. Mirrors the fal-media helper style so callers in this
// domain only need one import.
//
// Two submit paths map 1:1 onto the avatar paths in selectVideoModel():
//   · 1 image + audio  → POST /v3/videos   (type:"image")  → video_id
//   · video  + audio   → POST /v3/lipsyncs                  → lipsync_id
// Both are async, exactly like fal.queue.submit: submit returns an id that
// /api/video-status polls via getHeyGenStatus().
//
// Auth: HEYGEN_API_KEY via the x-api-key header. The image/audio/video fed to
// HeyGen are already the public fal-CDN https URLs the rest of the pipeline
// produces (they pass /api/generate-video's SSRF allowlist), so HeyGen fetches
// them directly — no asset upload to HeyGen is needed.

import {
  HEYGEN_CLIP_MODEL,
  HEYGEN_MODEL,
  type HeyGenKind,
} from "@/lib/heygen-constants";

export {
  HEYGEN_CLIP_MODEL,
  HEYGEN_LIPSYNC_COST,
  HEYGEN_MODEL,
  HEYGEN_TALKING_AVATAR_COST,
  heygenKindFromModel,
  type HeyGenKind,
} from "@/lib/heygen-constants";

const HEYGEN_BASE = process.env.HEYGEN_BASE_URL || "https://api.heygen.com";
// A status request is allowed to be transiently unavailable, but it must return
// control to our durable polling loop before the browser's own polling timeout.
const HEYGEN_REQUEST_TIMEOUT_MS = 15_000;

type HeyGenUseCase =
  | "digital-human-image"
  | "digital-human-lipsync"
  | "digital-human-voice"
  | "ai-clipping";

function fallbackModelForUseCase(useCase: HeyGenUseCase): string {
  if (useCase === "digital-human-lipsync") return HEYGEN_MODEL.lipsync;
  if (useCase === "digital-human-voice") return "heygen-voice";
  if (useCase === "ai-clipping") return HEYGEN_CLIP_MODEL;
  return HEYGEN_MODEL.image;
}

async function resolveHeyGenProvider(useCase: HeyGenUseCase): Promise<{
  baseURL: string;
  apiKey: string;
  model: string;
}> {
  const { resolveMediaProviderForUseCase } = await import("@/lib/media-provider-config");
  const provider = await resolveMediaProviderForUseCase(useCase);
  if (provider?.provider === "heygen") {
    return {
      baseURL: provider.baseURL || HEYGEN_BASE,
      apiKey: provider.apiKey,
      model: provider.model || fallbackModelForUseCase(useCase),
    };
  }

  const k = process.env.HEYGEN_API_KEY;
  if (!k) throw new Error("HEYGEN_API_KEY is not configured");
  return {
    baseURL: HEYGEN_BASE,
    apiKey: k,
    model: fallbackModelForUseCase(useCase),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function heygenFetch(path: string, init: RequestInit, useCase: HeyGenUseCase): Promise<any> {
  const provider = await resolveHeyGenProvider(useCase);
  const baseURL = provider.baseURL.replace(/\/+$/, "");
  const timeoutSignal = AbortSignal.timeout(HEYGEN_REQUEST_TIMEOUT_MS);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;
  const res = await fetch(`${baseURL}${path}`, {
    ...init,
    signal,
    headers: {
      "x-api-key": provider.apiKey,
      "content-type": "application/json",
      accept: "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const msg =
      json?.error?.message || json?.message || json?.error || text || res.statusText;
    throw new Error(
      `HeyGen ${path} ${res.status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`
    );
  }
  return json;
}

// HeyGen aspect_ratio supports auto/16:9/9:16/4:5/5:4/1:1. Map the app's ratios
// onto the nearest supported value; default to "auto" (matches the source).
const RATIO_TO_HEYGEN: Record<string, string> = {
  "16:9": "16:9",
  "9:16": "9:16",
  "1:1": "1:1",
  "4:3": "5:4",
  "3:4": "4:5",
  "4:5": "4:5",
  "5:4": "5:4",
  "21:9": "16:9",
  "智能比例": "auto",
};
function heygenAspect(ratio?: string): string {
  return (ratio && RATIO_TO_HEYGEN[ratio]) || "auto";
}

export interface SubmitImageArgs {
  imageUrl: string;
  audioUrl: string;
  ratio?: string;
  resolution?: "720p" | "1080p" | "4k";
}

// POST /v3/videos  (type:"image" + pre-recorded audio_url) → data.video_id.
// 720p default keeps cost down and matches the fal paths' default resolution.
export async function submitImageToVideo(args: SubmitImageArgs): Promise<string> {
  const body = {
    type: "image",
    image: { type: "url", url: args.imageUrl },
    audio_url: args.audioUrl,
    aspect_ratio: heygenAspect(args.ratio),
    resolution: args.resolution || "720p",
  };
  const json = await heygenFetch("/v3/videos", {
    method: "POST",
    body: JSON.stringify(body),
  }, "digital-human-image");
  const id = json?.data?.video_id;
  if (!id) {
    throw new Error(`HeyGen /v3/videos: no video_id in response: ${JSON.stringify(json)}`);
  }
  return id as string;
}

export interface SubmitLipsyncArgs {
  videoUrl: string;
  audioUrl: string;
  mode?: "speed" | "precision";
  enableDynamicDuration?: boolean;
}

// POST /v3/lipsyncs (replace a clip's audio + re-animate lips) → data.lipsync_id.
// "speed" mode is the cheaper default ($0.033/sec vs $0.067/sec precision).
export async function submitLipsync(args: SubmitLipsyncArgs): Promise<string> {
  const body = {
    video: { type: "url", url: args.videoUrl },
    audio: { type: "url", url: args.audioUrl },
    mode: args.mode || "speed",
    // Match the result to the replacement voice in HeyGen's async render. This
    // avoids locally downloading, re-encoding, and re-uploading the source clip.
    enable_dynamic_duration: args.enableDynamicDuration ?? true,
  };
  const json = await heygenFetch("/v3/lipsyncs", {
    method: "POST",
    body: JSON.stringify(body),
  }, "digital-human-lipsync");
  const id = json?.data?.lipsync_id;
  if (!id) {
    throw new Error(`HeyGen /v3/lipsyncs: no lipsync_id in response: ${JSON.stringify(json)}`);
  }
  return id as string;
}

export type HeyGenStatus =
  | { status: "COMPLETED"; videoUrl: string }
  | { status: "FAILED"; error: string }
  | { status: "IN_PROGRESS" };

// Poll GET /v3/videos/{id} or /v3/lipsyncs/{id}. Both v3 resources return
// { data: { status, video_url, failure_message } } (doc-verified). status is
// pending|processing|completed|failed for videos and pending|running|completed|
// failed for lipsync — anything not completed/failed maps to IN_PROGRESS.
// Mapped to the same shape the fal/ark branches of /api/video-status emit.
export async function getHeyGenStatus(id: string, kind: HeyGenKind): Promise<HeyGenStatus> {
  const path = kind === "lipsync" ? `/v3/lipsyncs/${id}` : `/v3/videos/${id}`;
  const json = await heygenFetch(path, { method: "GET" }, kind === "lipsync" ? "digital-human-lipsync" : "digital-human-image");
  const d = json?.data || {};
  const s = String(d.status || "").toLowerCase();

  if (s === "completed" || s === "success" || s === "done") {
    const url = d.video_url;
    if (!url) return { status: "FAILED", error: "HeyGen reported completed but returned no video_url" };
    return { status: "COMPLETED", videoUrl: url as string };
  }
  if (s === "failed" || s === "error") {
    return { status: "FAILED", error: d.failure_message || d.error || "HeyGen generation failed" };
  }
  return { status: "IN_PROGRESS" };
}

// ── AI Clipping (长视频自动切片 → 多条可发布短视频) ──────────────────────────────
//
// HeyGen AI Clipping takes ONE long source video (a public https url OR a HeyGen
// asset_id) and returns N short, caption-burned clips ranked by a virality score.
// Async, two-call shape like the avatar paths:
//   submit:  POST /v3/ai-clipping            → data.ai_clipping_id   (HTTP 202)
//   poll:    GET  /v3/ai-clipping/{id}        → data.{status,progress,clips[]}
// Reuses heygenFetch (x-api-key auth + base url + non-2xx throw) — no new client.

export interface SubmitAiClippingArgs {
  videoUrl?: string;
  assetId?: string;
  title?: string;
  inputLanguage?: string; // ISO-639-1; omit = HeyGen auto-detect.
  durationTypes?: string[]; // subset of "30" | "60" | "180" | "long"
  aspectRatio?: "portrait" | "landscape" | "square";
  captions?: boolean;
  captionStyle?: string; // "classic" | "bold"
  prompt?: string; // editorial guidance, <=500 chars
}

// POST /v3/ai-clipping → data.ai_clipping_id. Validates EXACTLY ONE source
// (videoUrl xor assetId). Title clamped <=255, prompt <=500. Defaults match the
// documented API: aspect_ratio "portrait", captions true, duration_types
// ["30","60"] when none given.
export async function submitAiClipping(args: SubmitAiClippingArgs): Promise<string> {
  const hasUrl = !!args.videoUrl;
  const hasAsset = !!args.assetId;
  if (hasUrl === hasAsset) {
    throw new Error("submitAiClipping: provide exactly one of videoUrl or assetId");
  }

  const video = hasUrl
    ? { type: "url", url: args.videoUrl }
    : { type: "asset_id", asset_id: args.assetId };

  const durationTypes =
    Array.isArray(args.durationTypes) && args.durationTypes.length
      ? args.durationTypes.slice(0, 4)
      : ["30", "60"];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const output_settings: Record<string, any> = {
    duration_types: durationTypes,
    aspect_ratio: args.aspectRatio || "portrait",
    captions: args.captions !== false,
  };
  if (args.captionStyle) output_settings.caption_style = args.captionStyle;
  if (args.prompt) output_settings.prompt = args.prompt.slice(0, 500);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: Record<string, any> = { video, output_settings };
  if (args.title) body.title = args.title.slice(0, 255);
  if (args.inputLanguage) body.input_language = args.inputLanguage;

  const json = await heygenFetch("/v3/ai-clipping", {
    method: "POST",
    body: JSON.stringify(body),
  }, "ai-clipping");
  // Defensive about nesting: documented under data, tolerate top-level too.
  const id = json?.data?.ai_clipping_id ?? json?.ai_clipping_id;
  if (!id) {
    throw new Error(`HeyGen /v3/ai-clipping: no ai_clipping_id in response: ${JSON.stringify(json)}`);
  }
  return String(id);
}

export interface SubmitClipJobArgs {
  videoUrl?: string;
  assetId?: string;
  title?: string;
  maxClips?: number;
  windows?: Array<{ start: number; end: number; label?: string }>;
  aspectRatio?: "portrait" | "landscape" | "square";
  captions?: boolean;
  instruction?: string;
}

function clipJobAspect(aspectRatio?: SubmitClipJobArgs["aspectRatio"]): "9:16" | "1:1" | "16:9" {
  if (aspectRatio === "landscape") return "16:9";
  if (aspectRatio === "square") return "1:1";
  return "9:16";
}

// POST /v3/clips -> data.clip_job_id. This is HeyGen's newer AI Clipping API:
// unlike /v3/ai-clipping, it has a structured max_clips field instead of relying
// on prompt text to suggest how many highlights the model should return.
export async function submitClipJob(args: SubmitClipJobArgs): Promise<string> {
  const hasUrl = !!args.videoUrl;
  const hasAsset = !!args.assetId;
  if (hasUrl === hasAsset) {
    throw new Error("submitClipJob: provide exactly one of videoUrl or assetId");
  }

  const video = hasUrl
    ? { type: "url", url: args.videoUrl }
    : { type: "asset_id", asset_id: args.assetId };
  const requestedMaxClips = Number(args.maxClips);
  const maxClips = Number.isFinite(requestedMaxClips)
    ? Math.max(1, Math.min(10, Math.round(requestedMaxClips)))
    : 5;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: Record<string, any> = {
    video,
    max_clips: maxClips,
    aspect_ratio: clipJobAspect(args.aspectRatio),
    enable_caption: args.captions !== false,
  };
  if (Array.isArray(args.windows) && args.windows.length > 0) {
    body.windows = args.windows
      .slice(0, 10)
      .map((window, index) => ({
        start: Math.max(0, Number(window.start) || 0),
        end: Math.max(0, Number(window.end) || 0),
        label: (window.label || `Smart highlight ${index + 1}`).slice(0, 120),
      }))
      .filter((window) => window.end > window.start);
    body.max_clips = body.windows.length || maxClips;
  }
  if (args.title) body.title = args.title.slice(0, 255);
  if (args.instruction) body.instruction = args.instruction.slice(0, 2000);

  const json = await heygenFetch("/v3/clips", {
    method: "POST",
    body: JSON.stringify(body),
  }, "ai-clipping");
  const id = json?.data?.clip_job_id ?? json?.clip_job_id;
  if (!id) {
    throw new Error(`HeyGen /v3/clips: no clip_job_id in response: ${JSON.stringify(json)}`);
  }
  return String(id);
}

export type ClipItemStatus = "pending" | "completed" | "failed";
export interface ClipResult {
  id: string;
  status: ClipItemStatus;
  durationSeconds: number;
  aspectRatio: string;
  title: string;
  viralityScore: number; // 0-100
  thumbnailUrl: string;
  videoUrl: string;
}

export type AiClippingJobStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface AiClippingStatus {
  status: AiClippingJobStatus;
  progress: number; // 0-100
  clips: ClipResult[];
  failureMessage?: string;
}

const JOB_STATUSES: AiClippingJobStatus[] = [
  "pending",
  "running",
  "completed",
  "failed",
  "cancelled",
];
const CLIP_STATUSES: ClipItemStatus[] = ["pending", "completed", "failed"];

function clampPercent(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

// GET /v3/ai-clipping/{id} → normalized camelCase status. Defensive about shape:
// reads json.data first, falls back to json. Unknown job status → "running"
// (keep polling); unknown clip status → "pending". Never throws on a missing
// field — only heygenFetch's non-2xx throws propagate.
export async function getAiClippingStatus(id: string): Promise<AiClippingStatus> {
  const json = await heygenFetch(`/v3/ai-clipping/${id}`, { method: "GET" }, "ai-clipping");
  const d = json?.data ?? json ?? {};

  const rawStatus = String(d.status || "").toLowerCase();
  const status: AiClippingJobStatus = (JOB_STATUSES as string[]).includes(rawStatus)
    ? (rawStatus as AiClippingJobStatus)
    : "running";

  const rawClips = Array.isArray(d.clips) ? d.clips : [];
  const failureMessage = [
    d.failure_message,
    d.failure_reason,
    d.error_message,
    d.error,
    d.message,
  ].find((value) => typeof value === "string" && value.trim().length > 0);
  const clips: ClipResult[] = rawClips.map((c: Record<string, unknown>) => {
    const cs = String(c?.status || "").toLowerCase();
    const clipStatus: ClipItemStatus = (CLIP_STATUSES as string[]).includes(cs)
      ? (cs as ClipItemStatus)
      : "pending";
    return {
      id: String(c?.id ?? ""),
      status: clipStatus,
      durationSeconds: Number(c?.duration_seconds ?? 0) || 0,
      aspectRatio: String(c?.aspect_ratio ?? ""),
      title: String(c?.title ?? ""),
      viralityScore: clampPercent(c?.virality_score),
      thumbnailUrl: String(c?.thumbnail_url ?? ""),
      videoUrl: String(c?.video_url ?? ""),
    };
  });

  return {
    status,
    progress: clampPercent(d.progress),
    clips,
    failureMessage: typeof failureMessage === "string" ? failureMessage : undefined,
  };
}

// GET /v3/clips/{clip_job_id} -> normalized AiClippingStatus.
export async function getClipJobStatus(id: string): Promise<AiClippingStatus> {
  const json = await heygenFetch(`/v3/clips/${id}`, { method: "GET" }, "ai-clipping");
  const d = json?.data ?? json ?? {};

  const rawStatus = String(d.status || "").toLowerCase();
  const status: AiClippingJobStatus = (JOB_STATUSES as string[]).includes(rawStatus)
    ? (rawStatus as AiClippingJobStatus)
    : "running";
  const rawClips = Array.isArray(d.clips) ? d.clips : [];
  const failureMessage = [
    d.failure_message,
    d.failure_reason,
    d.error_message,
    d.error,
    d.message,
  ].find((value) => typeof value === "string" && value.trim().length > 0);

  const clips: ClipResult[] = rawClips.map((c: Record<string, unknown>) => {
    const url = String(c?.url ?? c?.video_url ?? "");
    return {
      id: String(c?.id ?? ""),
      status: url ? "completed" : "pending",
      durationSeconds: Number(c?.duration ?? c?.duration_seconds ?? 0) || 0,
      aspectRatio: String(c?.aspect_ratio ?? ""),
      title: String(c?.label ?? c?.title ?? ""),
      viralityScore: clampPercent(
        typeof c?.score === "number" ? Number(c.score) * 100 : c?.virality_score,
      ),
      thumbnailUrl: String(c?.thumbnail_url ?? ""),
      videoUrl: url,
    };
  });

  return {
    status,
    progress: status === "completed" || status === "failed" || status === "cancelled" ? 100 : 0,
    clips,
    failureMessage: typeof failureMessage === "string" ? failureMessage : undefined,
  };
}

// ── Voice clone + TTS (口播 stages 2 & 4 move from fal/MiniMax to HeyGen) ───────
//
// Why: the avatar render (stage 5) is already HeyGen, and a HeyGen cloned voice
// id only works with HeyGen TTS — so cloning on HeyGen forces TTS onto HeyGen
// too. The fal MiniMax presets are untouched; spokesperson.synthesizeSpeech
// provider-routes by voice-id type so preset voices keep using MiniMax.
//
//   clone:  POST /v3/voices/clone  → voice_clone_id, ASYNC → poll GET
//           /v3/voices/{id} until data.status === "complete".
//   tts:    POST /v3/voices/speech → SYNC { data: { audio_url, duration } }.
//
// Both run on the long-lived Node (pm2) server with no serverless time cap, so
// the clone poll blocking the request for up to ~80s is safe.

export interface HeyGenCloneResult {
  voiceId: string;
  previewUrl?: string; // HeyGen-hosted 试听; the wizard just plays it client-side
}

export interface HeyGenCloneStatusResult {
  status: "processing" | "completed" | "failed";
  voiceId?: string;
  previewUrl?: string;
  error?: string;
}

// POST /v3/voices/clone (audio url) → voice_clone_id.
// `audioUrl` is the public fal-CDN url the wizard already uploaded; HeyGen
// fetches it directly (server is in Singapore, HeyGen reachable).
export async function submitVoiceCloneHeyGen(
  audioUrl: string,
  voiceName: string,
  language?: string,
): Promise<string> {
  const submit = await heygenFetch("/v3/voices/clone", {
    method: "POST",
    body: JSON.stringify({
      audio: { type: "url", url: audioUrl },
      voice_name: voiceName,
      ...(language ? { language } : {}),
      remove_background_noise: true,
    }),
  }, "digital-human-voice");
  const cloneId = submit?.data?.voice_clone_id;
  if (!cloneId) {
    throw new Error(`HeyGen /v3/voices/clone: no voice_clone_id: ${JSON.stringify(submit)}`);
  }
  return cloneId as string;
}

export async function getVoiceCloneStatusHeyGen(
  cloneId: string,
): Promise<HeyGenCloneStatusResult> {
  const json = await heygenFetch(`/v3/voices/${cloneId}`, { method: "GET" }, "digital-human-voice");
  const d = json?.data || {};
  const status = String(d.status || "").toLowerCase();

  if (status === "complete" || status === "completed") {
    if (!d.voice_id) {
      console.warn("[heygen] clone complete but no voice_id; using clone id", cloneId);
    }
    return {
      status: "completed",
      voiceId: (d.voice_id as string) || cloneId,
      previewUrl: d.preview_audio_url,
    };
  }
  if (status === "failed" || status === "error") {
    return {
      status: "failed",
      error: d.failure_message || d.error || "HeyGen voice clone failed",
    };
  }
  return { status: "processing" };
}

// Backward-compatible synchronous helper for any callers that still want the
// old "submit + wait" behavior.
export async function cloneVoiceHeyGen(
  audioUrl: string,
  voiceName: string,
  language?: string,
): Promise<HeyGenCloneResult> {
  const cloneId = await submitVoiceCloneHeyGen(audioUrl, voiceName, language);
  const DEADLINE = 80_000;
  const INTERVAL = 3_000;
  const start = Date.now();
  let lastPollError = "";
  for (;;) {
    try {
      const polled = await getVoiceCloneStatusHeyGen(cloneId);
      if (polled.status === "completed") {
        return { voiceId: polled.voiceId || cloneId, previewUrl: polled.previewUrl };
      }
      if (polled.status === "failed") {
        throw new Error(polled.error || "HeyGen voice clone failed");
      }
    } catch (e) {
      const m = String(e);
      if (/voice clone failed/i.test(m)) throw e;
      lastPollError = m;
    }
    if (Date.now() - start > DEADLINE) {
      throw new Error(
        `HeyGen voice clone timed out after 80s${lastPollError ? ` (last poll error: ${lastPollError})` : " (still processing)"}`,
      );
    }
    await new Promise((r) => setTimeout(r, INTERVAL));
  }
}

export interface HeyGenSpeechResult {
  audioUrl: string; // HeyGen-hosted (files.heygen.ai) — caller re-hosts to fal
  durationMs?: number;
}

// POST /v3/voices/speech (text + cloned voice_id) → synchronous audio url.
export async function synthesizeSpeechHeyGen(
  text: string,
  voiceId: string,
  speed = 1.0,
): Promise<HeyGenSpeechResult> {
  const clampedSpeed = Math.min(2, Math.max(0.5, Number(speed) || 1));
  const json = await heygenFetch("/v3/voices/speech", {
    method: "POST",
    body: JSON.stringify({ text, voice_id: voiceId, speed: clampedSpeed }),
  }, "digital-human-voice");
  const audioUrl = json?.data?.audio_url;
  if (!audioUrl) {
    throw new Error(`HeyGen /v3/voices/speech: no audio_url: ${JSON.stringify(json)}`);
  }
  const dur = json?.data?.duration;
  return {
    audioUrl: audioUrl as string,
    durationMs: typeof dur === "number" ? Math.round(dur * 1000) : undefined,
  };
}
