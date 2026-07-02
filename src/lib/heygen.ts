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

const HEYGEN_BASE = "https://api.heygen.com";

export type HeyGenKind = "image" | "lipsync";

// 算力 cost per HeyGen generation. HeyGen bills ~$0.05/sec (≈$3/min) from a
// separate prepaid USD wallet — ~2-3x the fal paths (talkingAvatar 55 /
// lipsync 45), so both HeyGen paths are priced at 120. Charged flat per
// generation (not duration-scaled) to match the existing credit model.
export const HEYGEN_TALKING_AVATAR_COST = 120;
export const HEYGEN_LIPSYNC_COST = 120;

// model strings round-tripped through the page back to /api/video-status. No
// "/" so they never collide with fal ids; the poll route matches "heygen".
export const HEYGEN_MODEL = {
  image: "heygen-image",
  lipsync: "heygen-lipsync",
} as const;

function apiKey(): string {
  const k = process.env.HEYGEN_API_KEY;
  if (!k) throw new Error("HEYGEN_API_KEY is not configured");
  return k;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function heygenFetch(path: string, init: RequestInit): Promise<any> {
  const res = await fetch(`${HEYGEN_BASE}${path}`, {
    ...init,
    headers: {
      "x-api-key": apiKey(),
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
  });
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
}

// POST /v3/lipsyncs (replace a clip's audio + re-animate lips) → data.lipsync_id.
// "speed" mode is the cheaper default ($0.033/sec vs $0.067/sec precision).
export async function submitLipsync(args: SubmitLipsyncArgs): Promise<string> {
  const body = {
    video: { type: "url", url: args.videoUrl },
    audio: { type: "url", url: args.audioUrl },
    mode: args.mode || "speed",
  };
  const json = await heygenFetch("/v3/lipsyncs", {
    method: "POST",
    body: JSON.stringify(body),
  });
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

export const HEYGEN_CLIP_MODEL = "heygen-clip";

export interface SubmitClipJobArgs {
  videoUrl: string;
  maxClips: number;
  instruction?: string;
  aspectRatio?: "9:16" | "1:1" | "16:9";
  enableCaption?: boolean;
  title?: string;
}

export interface ClipResult {
  id?: string;
  url: string;
  title?: string;
  transcript?: string;
  thumbnailUrl?: string;
  startSeconds?: number;
  endSeconds?: number;
  durationSeconds?: number;
}

export interface AiClippingStatus {
  status: "pending" | "processing" | "completed" | "failed";
  progress: number;
  clips: ClipResult[];
  error?: string;
}

function normalizeMaxClips(value: number): number {
  const normalized = Number.isFinite(value) ? Math.trunc(value) : 5;
  return Math.min(10, Math.max(1, normalized));
}

export async function submitClipJob(args: SubmitClipJobArgs): Promise<string> {
  const json = await heygenFetch("/v3/clips", {
    method: "POST",
    body: JSON.stringify({
      video: { type: "url", url: args.videoUrl },
      max_clips: normalizeMaxClips(args.maxClips),
      instruction: args.instruction,
      aspect_ratio: args.aspectRatio ?? "9:16",
      enable_caption: args.enableCaption !== false,
      title: args.title?.slice(0, 255),
    }),
  });
  const id = String(json?.data?.clip_job_id ?? json?.clip_job_id ?? "");
  if (!id) {
    throw new Error(`HeyGen /v3/clips: no clip_job_id in response: ${JSON.stringify(json)}`);
  }
  return id;
}

export async function getClipJobStatus(id: string): Promise<AiClippingStatus> {
  const json = await heygenFetch(`/v3/clips/${id}`, { method: "GET" });
  const d = json?.data ?? {};
  const status = normalizeClipStatus(d.status ?? json?.status);
  const progress = normalizeProgress(d.progress ?? d.progress_percentage ?? json?.progress);
  const clips = Array.isArray(d.clips) ? d.clips.map(normalizeClipResult).filter(Boolean) as ClipResult[] : [];
  const error = firstString(d.failure_message, d.error, json?.error?.message, json?.message);

  return {
    status,
    progress,
    clips,
    ...(error ? { error } : {}),
  };
}

// Poll GET /v3/videos/{id} or /v3/lipsyncs/{id}. Both v3 resources return
// { data: { status, video_url, failure_message } } (doc-verified). status is
// pending|processing|completed|failed for videos and pending|running|completed|
// failed for lipsync — anything not completed/failed maps to IN_PROGRESS.
// Mapped to the same shape the fal/ark branches of /api/video-status emit.
export async function getHeyGenStatus(id: string, kind: HeyGenKind): Promise<HeyGenStatus> {
  const path = kind === "lipsync" ? `/v3/lipsyncs/${id}` : `/v3/videos/${id}`;
  const json = await heygenFetch(path, { method: "GET" });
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

// Map a round-tripped model string back to its HeyGen kind (used by the poll
// route, which only has the model string from the query params).
export function heygenKindFromModel(model: string | null | undefined): HeyGenKind | null {
  if (!model) return null;
  if (model === HEYGEN_MODEL.lipsync) return "lipsync";
  if (model === HEYGEN_MODEL.image) return "image";
  if (model.startsWith("heygen")) return "image"; // defensive default
  return null;
}

function normalizeClipStatus(raw: unknown): AiClippingStatus["status"] {
  const status = String(raw ?? "").toLowerCase();
  if (status === "completed" || status === "success" || status === "done") return "completed";
  if (status === "failed" || status === "error" || status === "cancelled" || status === "canceled") return "failed";
  if (status === "processing" || status === "running" || status === "in_progress") return "processing";
  return "pending";
}

function normalizeProgress(raw: unknown): number {
  const value = typeof raw === "number" ? raw : Number.parseFloat(String(raw ?? ""));
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function normalizeClipResult(raw: unknown): ClipResult | null {
  if (!raw || typeof raw !== "object") return null;
  const clip = raw as Record<string, unknown>;
  const url = firstString(clip.video_url, clip.url, clip.clip_url);
  if (!url) return null;

  return {
    id: firstString(clip.clip_id, clip.id) || undefined,
    url,
    title: firstString(clip.title) || undefined,
    transcript: firstString(clip.transcript, clip.caption, clip.summary) || undefined,
    thumbnailUrl: firstString(clip.thumbnail_url, clip.poster_url) || undefined,
    startSeconds: firstNumber(clip.start_time, clip.start_seconds),
    endSeconds: firstNumber(clip.end_time, clip.end_seconds),
    durationSeconds: firstNumber(clip.duration, clip.duration_seconds),
  };
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string") {
      const parsed = Number.parseFloat(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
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

// POST /v3/voices/clone (audio url) → voice_clone_id, then poll until ready.
// `audioUrl` is the public fal-CDN url the wizard already uploaded; HeyGen
// fetches it directly (server is in Singapore, HeyGen reachable).
export async function cloneVoiceHeyGen(
  audioUrl: string,
  voiceName: string,
  language?: string,
): Promise<HeyGenCloneResult> {
  const submit = await heygenFetch("/v3/voices/clone", {
    method: "POST",
    body: JSON.stringify({
      audio: { type: "url", url: audioUrl },
      voice_name: voiceName,
      ...(language ? { language } : {}),
      remove_background_noise: true,
    }),
  });
  const cloneId = submit?.data?.voice_clone_id;
  if (!cloneId) {
    throw new Error(`HeyGen /v3/voices/clone: no voice_clone_id: ${JSON.stringify(submit)}`);
  }

  // Poll GET /v3/voices/{id} until status === "complete" (or "failed"). Instant
  // clone usually finishes in seconds; cap at ~80s with 3s intervals. A single
  // transient poll error (network blip / 5xx) must NOT discard a clone that is
  // genuinely in progress, so per-poll failures are swallowed until the deadline.
  const DEADLINE = 80_000;
  const INTERVAL = 3_000;
  const start = Date.now();
  let lastPollError = "";
  for (;;) {
    try {
      const json = await heygenFetch(`/v3/voices/${cloneId}`, { method: "GET" });
      const d = json?.data || {};
      const status = String(d.status || "").toLowerCase();
      if (status === "complete" || status === "completed") {
        // The completed clone's reusable id is data.voice_id; fall back to the
        // submit id only if HeyGen omits it (they are typically the same).
        if (!d.voice_id) {
          console.warn("[heygen] clone complete but no voice_id; using clone id", cloneId);
        }
        return { voiceId: (d.voice_id as string) || cloneId, previewUrl: d.preview_audio_url };
      }
      if (status === "failed" || status === "error") {
        throw new Error(d.failure_message || d.error || "HeyGen voice clone failed");
      }
    } catch (e) {
      // A genuine "failed" status throws above and must propagate; transient
      // fetch/5xx errors are retried until the deadline.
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
  });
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
