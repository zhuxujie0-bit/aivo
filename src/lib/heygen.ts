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
