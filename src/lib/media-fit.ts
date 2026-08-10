// ── Lip-sync duration auto-fit ───────────────────────────────────────────────
//
// HeyGen's /v3/lipsyncs requires the audio and video durations to be within 15%
// of each other, else it FAILS the render (after a 1–2 min wait) with
// "The audio and video durations are too different …".
//
// In the 口播数字人 wizard the audio is TTS of the user's script and the video is
// their uploaded clip, so a long script onto a short clip routinely trips this.
// Rather than hard-stop the user, we AUTO-FIT before submitting: the TTS audio is
// the source of truth. We loop a shorter source video or trim only an overlong
// source video, then re-host it for HeyGen. Never blocks; if a duration can't be
// read we pass through untouched.
//
// IMPORTANT: ffmpeg is NEVER pointed at a remote URL — the fal CDN rejects ffmpeg's
// own HTTP fetch (no Duration is read), which silently defeated the fit. Instead we
// download the file with Node's fetch (which works for fal.media everywhere else in
// the app), then run ffmpeg on the LOCAL file. Bundled ffmpeg-static binary; no
// system install. fal.storage is used purely for HOSTING the trimmed result (the
// lip-sync MODEL stays HeyGen).

import { promises as fs } from "fs";
import {
  runFfmpeg,
  downloadToTemp as coreDownloadToTemp,
  probeLocalDurationSec,
  uploadFileToFal,
  tempPath,
} from "@/lib/ffmpeg-core";

// Browser/media metadata hints can be rounded differently than HeyGen's exact
// probe. Stay below the provider's hard 15% limit so near-edge clips are fitted
// before the paid render is submitted.
const FIT_SAFETY_TOLERANCE = 0.12;

export type LipsyncDurationAction = null | "loop-video" | "trim-video";

/**
 * Keep the spoken script intact. This is pure on purpose so the production rule
 * can be tested without downloading media or calling any external provider.
 */
export function planLipsyncDurationFit(args: {
  videoSec: number;
  audioSec: number;
}): { action: LipsyncDurationAction; targetSec?: number } {
  const { videoSec, audioSec } = args;
  const diff = Math.abs(audioSec - videoSec) / Math.max(audioSec, videoSec);
  if (diff <= FIT_SAFETY_TOLERANCE) return { action: null };
  if (audioSec > videoSec) return { action: "loop-video", targetSec: audioSec };
  return { action: "trim-video", targetSec: audioSec };
}

// Thin wrapper preserving this module's audio/video → mp3/mp4 mapping over the
// generic ffmpeg-core downloader.
function downloadToTemp(url: string, kind: "audio" | "video"): Promise<string> {
  return coreDownloadToTemp(url, kind === "audio" ? "mp3" : "mp4");
}

// Resolve a media duration: prefer the caller's hint (TTS length / client probe),
// else download + probe locally. Null on any failure.
async function resolveDurationSec(url: string, hintMs: number | undefined, kind: "audio" | "video"): Promise<number | null> {
  if (hintMs && hintMs > 0) return hintMs / 1000;
  let tmp: string | null = null;
  try {
    tmp = await downloadToTemp(url, kind);
    return await probeLocalDurationSec(tmp);
  } catch {
    return null;
  } finally {
    if (tmp) fs.unlink(tmp).catch(() => {});
  }
}

// Trim a media url to `targetSec` from the start (download → re-encode for an exact
// cut → upload to fal.storage). All ffmpeg work is on a LOCAL file.
async function trimToFal(url: string, targetSec: number, kind: "audio" | "video"): Promise<string> {
  const src = await downloadToTemp(url, kind);
  const out = tempPath(kind === "audio" ? "mp3" : "mp4");
  const t = targetSec.toFixed(3);
  const args = kind === "audio"
    ? ["-y", "-i", src, "-t", t, "-c:a", "libmp3lame", "-q:a", "2", out]
    : ["-y", "-i", src, "-t", t, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", out];
  try {
    const { code, stderr } = await runFfmpeg(args);
    if (code !== 0) throw new Error(`ffmpeg trim exited ${code}: ${stderr.slice(-300)}`);
    return await uploadFileToFal(out, kind === "audio" ? "audio/mpeg" : "video/mp4");
  } finally {
    fs.unlink(src).catch(() => {});
    fs.unlink(out).catch(() => {});
  }
}

/** Build the local ffmpeg command used to extend a talking-head source clip. */
export function buildLoopVideoArgs(source: string, output: string, targetSec: number): string[] {
  return [
    "-y",
    "-stream_loop", "-1",
    "-i", source,
    "-t", targetSec.toFixed(3),
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-movflags", "+faststart",
    output,
  ];
}

// Loop a short source clip locally, then host the result where HeyGen can fetch
// it. The TTS audio remains untouched and is supplied separately to HeyGen.
async function loopVideoToFal(url: string, targetSec: number): Promise<string> {
  const src = await downloadToTemp(url, "video");
  const out = tempPath("mp4");
  try {
    const { code, stderr } = await runFfmpeg(buildLoopVideoArgs(src, out, targetSec));
    if (code !== 0) throw new Error(`ffmpeg loop exited ${code}: ${stderr.slice(-300)}`);
    return await uploadFileToFal(out, "video/mp4");
  } finally {
    fs.unlink(src).catch(() => {});
    fs.unlink(out).catch(() => {});
  }
}

export interface FitResult {
  videoUrl: string;
  audioUrl: string;
  adjustment: LipsyncDurationAction;
  videoSec?: number;
  audioSec?: number;
  targetSec?: number;
}

/**
 * Ensure audio & video are within HeyGen's 15% duration tolerance while retaining
 * the complete TTS audio. A short source video is looped; a long source video is
 * trimmed. Pass `audioDurationMs` / `videoDurationMs` skips probe downloads.
 */
export async function fitForLipsync(opts: {
  videoUrl: string;
  audioUrl: string;
  audioDurationMs?: number;
  videoDurationMs?: number;
}): Promise<FitResult> {
  const [videoSec, audioSec] = await Promise.all([
    resolveDurationSec(opts.videoUrl, opts.videoDurationMs, "video"),
    resolveDurationSec(opts.audioUrl, opts.audioDurationMs, "audio"),
  ]);

  // Can't read one of them → don't touch anything; let HeyGen handle it.
  if (!videoSec || !audioSec) {
    return { videoUrl: opts.videoUrl, audioUrl: opts.audioUrl, adjustment: null, videoSec: videoSec ?? undefined, audioSec: audioSec ?? undefined };
  }

  const plan = planLipsyncDurationFit({ videoSec, audioSec });
  if (!plan.action || !plan.targetSec) {
    return { videoUrl: opts.videoUrl, audioUrl: opts.audioUrl, adjustment: null, videoSec, audioSec };
  }

  if (plan.action === "loop-video") {
    const videoUrl = await loopVideoToFal(opts.videoUrl, plan.targetSec);
    return { videoUrl, audioUrl: opts.audioUrl, adjustment: plan.action, videoSec, audioSec, targetSec: plan.targetSec };
  }
  const videoUrl = await trimToFal(opts.videoUrl, plan.targetSec, "video");
  return { videoUrl, audioUrl: opts.audioUrl, adjustment: plan.action, videoSec, audioSec, targetSec: plan.targetSec };
}
