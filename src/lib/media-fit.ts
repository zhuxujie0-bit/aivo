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
// IMPORTANT: ffmpeg is NEVER pointed at a remote URL — the fal CDN rejects ffmpeg's
// own HTTP fetch (no Duration is read), which silently defeated the fit. Instead we
// download the file with Node's fetch (which works for fal.media everywhere else in
// the app), then run ffmpeg on the LOCAL file. Bundled ffmpeg-static binary; no
// system install. fal.storage is used purely for HOSTING the trimmed result (the
// lip-sync MODEL stays HeyGen).

import { spawn } from "child_process";
import { promises as fs, existsSync } from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import ffmpegPath from "ffmpeg-static";
import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });

// Resolve a REAL ffmpeg binary. `ffmpeg-static`'s exported path is computed from
// its module __dirname; if Next bundles the route, that path points next to the
// bundled file and `spawn` ENOENTs. So prefer the export, but fall back to the
// actual node_modules location (relative to cwd) and finally a system ffmpeg.
function resolveFfmpeg(): string {
  const candidates = [
    ffmpegPath as unknown as string,
    path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].filter((p): p is string => typeof p === "string" && p.length > 0);
  for (const c of candidates) {
    try { if (existsSync(c)) return c; } catch { /* keep trying */ }
  }
  return "ffmpeg"; // last resort: rely on PATH
}
const FFMPEG = resolveFfmpeg();
const TOLERANCE = 0.15; // within this fraction → no trim needed (HeyGen's tolerance)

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

// Download a (fal CDN) url to a temp file via Node fetch — NOT ffmpeg, which the
// CDN rejects. Returns the temp path; caller must unlink it.
async function downloadToTemp(url: string, kind: "audio" | "video"): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const ext = kind === "audio" ? "mp3" : "mp4";
  const tmp = path.join(os.tmpdir(), `lipfit-src-${randomUUID()}.${ext}`);
  await fs.writeFile(tmp, buf);
  return tmp;
}

/** Local-file media duration in seconds via ffmpeg. Null if unreadable. */
async function probeLocalDurationSec(file: string): Promise<number | null> {
  try {
    const { stderr } = await runFfmpeg(["-hide_banner", "-i", file]);
    return parseDurationSec(stderr);
  } catch {
    return null;
  }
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
  const out = path.join(os.tmpdir(), `lipfit-out-${randomUUID()}.${kind === "audio" ? "mp3" : "mp4"}`);
  const t = targetSec.toFixed(3);
  const args = kind === "audio"
    ? ["-y", "-i", src, "-t", t, "-c:a", "libmp3lame", "-q:a", "2", out]
    : ["-y", "-i", src, "-t", t, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", out];
  try {
    const { code, stderr } = await runFfmpeg(args);
    if (code !== 0) throw new Error(`ffmpeg trim exited ${code}: ${stderr.slice(-300)}`);
    const buf = await fs.readFile(out);
    const blob = new Blob([new Uint8Array(buf)], { type: kind === "audio" ? "audio/mpeg" : "video/mp4" });
    return await fal.storage.upload(blob);
  } finally {
    fs.unlink(src).catch(() => {});
    fs.unlink(out).catch(() => {});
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
 * longer one's end to match the shorter. Pass `audioDurationMs` / `videoDurationMs`
 * (e.g. from TTS + the uploaded clip) to skip the probe download. Returns the
 * possibly-new urls + what was trimmed (for a soft UI notice). Pass-through
 * (trimmed:null) on any read failure.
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
