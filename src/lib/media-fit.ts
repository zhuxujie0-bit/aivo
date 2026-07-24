// ── Lip-sync duration auto-fit ───────────────────────────────────────────────
//
// HeyGen's /v3/lipsyncs requires the audio and video durations to be within 15%
// of each other, else it FAILS the render (after a 1–2 min wait) with
// "The audio and video durations are too different …".
//
// In the 口播数字人 wizard the audio is TTS of the user's script and the video is
// their uploaded clip, so translated/cloned speech can easily run longer than the
// source clip. We preserve the full speech: shorter speech trims video; longer
// speech extends video by freezing tiny overruns, slowing moderate overruns, and
// looping large overruns. Never blocks; if a duration can't be read we pass
// through untouched.
//
// IMPORTANT: ffmpeg is NEVER pointed at a remote URL — the fal CDN rejects ffmpeg's
// own HTTP fetch (no Duration is read), which silently defeated the fit. Instead we
// download the file with Node's fetch (which works for fal.media everywhere else in
// the app), then run ffmpeg on the LOCAL file. Bundled ffmpeg-static binary; no
// system install. fal.storage is used purely for HOSTING the fitted result (the
// lip-sync MODEL stays HeyGen).

import { promises as fs } from "fs";
import {
  runFfmpeg,
  downloadToTemp as coreDownloadToTemp,
  probeLocalDurationSec,
  uploadFileToFal,
  tempPath,
} from "@/lib/ffmpeg-core";

const FIT_TOLERANCE_SEC = 0.08;
const FREEZE_TAIL_SEC = 1;
const SLOW_RATIO = 1.25;

export type FitAction =
  | null
  | "video_trimmed"
  | "video_extended_freeze"
  | "video_slowed"
  | "video_extended_loop";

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

async function runVideoFitToFal(
  url: string,
  buildArgs: (src: string, out: string) => string[],
  label: string,
): Promise<string> {
  const src = await downloadToTemp(url, "video");
  const out = tempPath("mp4");
  try {
    const args = buildArgs(src, out);
    const { code, stderr } = await runFfmpeg(args);
    if (code !== 0) throw new Error(`ffmpeg ${label} exited ${code}: ${stderr.slice(-300)}`);
    return await uploadFileToFal(out, "video/mp4");
  } finally {
    fs.unlink(src).catch(() => {});
    fs.unlink(out).catch(() => {});
  }
}

// HeyGen validates the fitted MP4's audio stream even though it receives the
// spoken track separately. Always synthesize a compatible silent AAC stream so
// a source upload without audio cannot make the lipsync request fail.
function lipsyncAacAudioArgs(targetSec: string): string[] {
  return [
    "-f",
    "lavfi",
    "-t",
    targetSec,
    "-i",
    "anullsrc=channel_layout=stereo:sample_rate=48000",
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
  ];
}

// Trim video to the speech duration and retain a valid audio track for HeyGen.
async function trimVideoToFal(url: string, targetSec: number): Promise<string> {
  const t = targetSec.toFixed(3);
  return await runVideoFitToFal(url, (src, out) => [
    "-y",
    "-i",
    src,
    ...lipsyncAacAudioArgs(t),
    "-t",
    t,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ], "trim video");
}

async function freezeExtendVideoToFal(url: string, videoSec: number, targetSec: number): Promise<string> {
  const pad = Math.max(targetSec - videoSec, 0.001).toFixed(3);
  const target = targetSec.toFixed(3);
  return await runVideoFitToFal(url, (src, out) => [
    "-y",
    "-i",
    src,
    ...lipsyncAacAudioArgs(target),
    "-t",
    target,
    "-vf",
    `tpad=stop_mode=clone:stop_duration=${pad},trim=duration=${target},setpts=PTS-STARTPTS`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ], "freeze-extend video");
}

async function slowVideoToFal(url: string, videoSec: number, targetSec: number): Promise<string> {
  const factor = targetSec / videoSec;
  const target = targetSec.toFixed(3);
  return await runVideoFitToFal(url, (src, out) => [
    "-y",
    "-i",
    src,
    ...lipsyncAacAudioArgs(target),
    "-t",
    target,
    "-vf",
    `setpts=${factor.toFixed(6)}*PTS`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ], "slow video");
}

async function loopExtendVideoToFal(url: string, targetSec: number): Promise<string> {
  const target = targetSec.toFixed(3);
  return await runVideoFitToFal(url, (src, out) => [
    "-y",
    "-stream_loop",
    "-1",
    "-i",
    src,
    ...lipsyncAacAudioArgs(target),
    "-t",
    target,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ], "loop-extend video");
}

async function extendVideoForAudioToFal(
  url: string,
  videoSec: number,
  audioSec: number,
): Promise<{ videoUrl: string; fitAction: Exclude<FitAction, null | "video_trimmed"> }> {
  const extraSec = audioSec - videoSec;
  const ratio = audioSec / videoSec;
  if (extraSec <= FREEZE_TAIL_SEC) {
    return {
      videoUrl: await freezeExtendVideoToFal(url, videoSec, audioSec),
      fitAction: "video_extended_freeze",
    };
  }
  if (ratio <= SLOW_RATIO) {
    return {
      videoUrl: await slowVideoToFal(url, videoSec, audioSec),
      fitAction: "video_slowed",
    };
  }
  return {
    videoUrl: await loopExtendVideoToFal(url, audioSec),
    fitAction: "video_extended_loop",
  };
}

export interface FitResult {
  videoUrl: string;
  audioUrl: string;
  trimmed: null | "audio" | "video";
  fitAction: FitAction;
  videoSec?: number;
  audioSec?: number;
  targetSec?: number;
}

/**
 * Fit video to cloned/TTS speech before HeyGen lipsync. Pass `audioDurationMs` /
 * `videoDurationMs` (e.g. from TTS + the uploaded clip) to skip probe downloads.
 * Returns possibly-new urls plus a fitAction for a soft UI notice. Pass-through
 * on any read failure.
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
    return { videoUrl: opts.videoUrl, audioUrl: opts.audioUrl, trimmed: null, fitAction: null, videoSec: videoSec ?? undefined, audioSec: audioSec ?? undefined };
  }

  if (Math.abs(audioSec - videoSec) <= FIT_TOLERANCE_SEC) {
    return { videoUrl: opts.videoUrl, audioUrl: opts.audioUrl, trimmed: null, fitAction: null, videoSec, audioSec };
  }

  if (audioSec > videoSec) {
    const fit = await extendVideoForAudioToFal(opts.videoUrl, videoSec, audioSec);
    return {
      videoUrl: fit.videoUrl,
      audioUrl: opts.audioUrl,
      trimmed: null,
      fitAction: fit.fitAction,
      videoSec,
      audioSec,
      targetSec: audioSec,
    };
  }
  const videoUrl = await trimVideoToFal(opts.videoUrl, audioSec);
  return { videoUrl, audioUrl: opts.audioUrl, trimmed: "video", fitAction: "video_trimmed", videoSec, audioSec, targetSec: audioSec };
}
