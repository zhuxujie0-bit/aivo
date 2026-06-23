// ── Lip-sync duration auto-fit ───────────────────────────────────────────────
//
// HeyGen's /v3/lipsyncs requires the audio and video durations to be within 15%
// of each other, else it FAILS the render (after a 1–2 min wait) with
// "The audio and video durations are too different …".
//
// In the 口播数字人 wizard the audio is TTS of the user's script and the video is
// their uploaded clip, so a long script onto a short clip routinely trips this.
// Rather than hard-stop the user, we AUTO-FIT before submitting: trim the LONGER
// of the two down to the shorter one's length (from the end), re-host it, and let
// HeyGen run. Never blocks; if a duration can't be read we pass through untouched.
//
// Only ffmpeg is used (the bundled ffmpeg-static binary — no system install on the
// Contabo server). Duration is parsed from ffmpeg's own output, so there's no
// second binary (ffprobe) to depend on. fal.storage is used purely for HOSTING the
// trimmed file (the lip-sync MODEL stays HeyGen).

import { spawn } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import ffmpegPath from "ffmpeg-static";
import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });

const FFMPEG = (ffmpegPath as unknown as string) || "ffmpeg";

// Within this fraction → no trim needed (matches HeyGen's tolerance).
const TOLERANCE = 0.15;

// Run ffmpeg; resolve with {code, stderr} regardless of exit status (a probe runs
// ffmpeg with no output file, which exits non-zero by design but still prints the
// duration to stderr). Rejects only if the binary can't be spawned.
function runFfmpeg(args: string[]): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    p.stderr.on("data", (d) => { stderr += d.toString(); });
    p.on("error", reject);
    p.on("close", (code) => resolve({ code, stderr }));
  });
}

function parseDurationSec(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const total = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

/** Media duration in seconds via ffmpeg header read over the URL. Null if unreadable. */
export async function probeDurationSec(url: string): Promise<number | null> {
  try {
    const { stderr } = await runFfmpeg(["-hide_banner", "-i", url]);
    return parseDurationSec(stderr);
  } catch {
    return null;
  }
}

// Trim a media URL to `targetSec` from the start (re-encode for an exact cut),
// then upload the result to fal.storage and return the hosted URL.
async function trimToFal(url: string, targetSec: number, kind: "audio" | "video"): Promise<string> {
  const tmp = path.join(os.tmpdir(), `lipfit-${randomUUID()}.${kind === "audio" ? "mp3" : "mp4"}`);
  const t = targetSec.toFixed(3);
  const args = kind === "audio"
    ? ["-y", "-i", url, "-t", t, "-c:a", "libmp3lame", "-q:a", "2", tmp]
    : ["-y", "-i", url, "-t", t, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", tmp];
  try {
    const { code } = await runFfmpeg(args);
    if (code !== 0) throw new Error(`ffmpeg trim exited ${code}`);
    const buf = await fs.readFile(tmp);
    const blob = new Blob([new Uint8Array(buf)], { type: kind === "audio" ? "audio/mpeg" : "video/mp4" });
    return await fal.storage.upload(blob);
  } finally {
    fs.unlink(tmp).catch(() => {});
  }
}

export interface FitResult {
  videoUrl: string;
  audioUrl: string;
  trimmed: null | "audio" | "video";
  videoSec?: number;
  audioSec?: number;
  targetSec?: number;
}

/**
 * Ensure audio & video are within HeyGen's 15% duration tolerance by trimming the
 * longer one's end to match the shorter. Pass `audioDurationMs` (e.g. from the TTS
 * response) to skip probing the audio. Returns the possibly-new urls + what was
 * trimmed (for a soft UI notice). Pass-through (trimmed:null) on any read failure.
 */
export async function fitForLipsync(opts: {
  videoUrl: string;
  audioUrl: string;
  audioDurationMs?: number;
}): Promise<FitResult> {
  const [videoSec, audioSec] = await Promise.all([
    probeDurationSec(opts.videoUrl),
    opts.audioDurationMs && opts.audioDurationMs > 0
      ? Promise.resolve(opts.audioDurationMs / 1000)
      : probeDurationSec(opts.audioUrl),
  ]);

  // Can't read one of them → don't touch anything; let HeyGen handle it.
  if (!videoSec || !audioSec) {
    return { videoUrl: opts.videoUrl, audioUrl: opts.audioUrl, trimmed: null, videoSec: videoSec ?? undefined, audioSec: audioSec ?? undefined };
  }

  const diff = Math.abs(audioSec - videoSec) / Math.max(audioSec, videoSec);
  if (diff <= TOLERANCE) {
    return { videoUrl: opts.videoUrl, audioUrl: opts.audioUrl, trimmed: null, videoSec, audioSec };
  }

  const target = Math.min(audioSec, videoSec);
  if (audioSec > videoSec) {
    const audioUrl = await trimToFal(opts.audioUrl, target, "audio");
    return { videoUrl: opts.videoUrl, audioUrl, trimmed: "audio", videoSec, audioSec, targetSec: target };
  }
  const videoUrl = await trimToFal(opts.videoUrl, target, "video");
  return { videoUrl, audioUrl: opts.audioUrl, trimmed: "video", videoSec, audioSec, targetSec: target };
}
