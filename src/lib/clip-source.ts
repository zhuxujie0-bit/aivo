import { fal } from "@fal-ai/client";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FFMPEG, parseDurationSec } from "@/lib/ffmpeg-core";

fal.config({ credentials: process.env.FAL_KEY });

const MIN_CLIP_SOURCE_DURATION_SECONDS = 30;

export interface PreparedClipSource {
  sourceUrl: string;
  originalDurationSeconds: number;
  preparedDurationSeconds: number;
  prepared: boolean;
}

export interface LocalClipResult {
  id: string;
  url: string;
  title: string;
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
}

export async function prepareClipSource(videoUrl: string): Promise<PreparedClipSource> {
  const input = await downloadVideo(videoUrl);

  return withTempVideoPaths(input, async (inPath, outPath) => {
    const originalDurationSeconds = await probeDurationSecondsFromPath(inPath);
    if (originalDurationSeconds >= MIN_CLIP_SOURCE_DURATION_SECONDS) {
      return {
        sourceUrl: videoUrl,
        originalDurationSeconds,
        preparedDurationSeconds: originalDurationSeconds,
        prepared: false,
      };
    }

    const padSeconds = Math.max(0, MIN_CLIP_SOURCE_DURATION_SECONDS - originalDurationSeconds);
    const hasAudioStream = await hasAudioStreamAtPath(inPath);
    const out = await runFfmpegPadFromPath(inPath, outPath, padSeconds, hasAudioStream);
    const sourceUrl = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "video/mp4" }));

    return {
      sourceUrl,
      originalDurationSeconds,
      preparedDurationSeconds: MIN_CLIP_SOURCE_DURATION_SECONDS,
      prepared: true,
    };
  });
}

export async function generateLocalClipPack(
  videoUrl: string,
  maxClips: number,
  aspectRatio: "9:16" | "1:1" | "16:9" = "9:16",
): Promise<LocalClipResult[]> {
  const input = await downloadVideo(videoUrl);
  const dir = await mkdtemp(join(tmpdir(), "clip-pack-"));
  const inPath = join(dir, "input.mp4");

  try {
    await writeFile(inPath, input);
    const duration = await probeDurationSecondsFromPath(inPath, videoUrl);
    const hasAudioStream = await hasAudioStreamAtPath(inPath);
    const count = Math.max(1, Math.min(10, Math.trunc(maxClips || 1)));
    const clipDuration = Math.min(30, Math.max(3, duration / Math.min(count, Math.max(1, Math.floor(duration / 3)))));
    const usableCount = duration <= clipDuration ? 1 : Math.min(count, Math.floor(duration / Math.max(clipDuration * 0.6, 3)));
    const startMax = Math.max(0, duration - clipDuration);
    const starts = Array.from({ length: Math.max(1, usableCount) }, (_, index) => {
      if (usableCount <= 1) return 0;
      return (startMax * index) / (usableCount - 1);
    });

    const clips: LocalClipResult[] = [];
    for (let index = 0; index < starts.length; index += 1) {
      const startSeconds = starts[index];
      const endSeconds = Math.min(duration, startSeconds + clipDuration);
      const outPath = join(dir, `clip-${index + 1}.mp4`);
      await runFfmpegSegmentFromPath(
        inPath,
        outPath,
        startSeconds,
        Math.max(1, endSeconds - startSeconds),
        hasAudioStream,
        aspectRatio,
      );
      const output = await readFile(outPath);
      const url = await fal.storage.upload(new Blob([new Uint8Array(output)], { type: "video/mp4" }));
      clips.push({
        id: `local-${index + 1}`,
        url,
        title: `剪辑 ${index + 1}`,
        startSeconds,
        endSeconds,
        durationSeconds: endSeconds - startSeconds,
      });
    }
    return clips;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function probeDurationSeconds(videoUrl: string): Promise<number> {
  const input = await downloadVideo(videoUrl);
  return withTempVideoPaths(input, (inPath) => probeDurationSecondsFromPath(inPath, videoUrl));
}

export async function runFfmpegPad(videoUrl: string, padSeconds: number): Promise<Buffer> {
  const input = await downloadVideo(videoUrl);
  return withTempVideoPaths(input, async (inPath, outPath) => {
    const hasAudioStream = await hasAudioStreamAtPath(inPath);
    return runFfmpegPadFromPath(inPath, outPath, padSeconds, hasAudioStream);
  });
}

async function downloadVideo(videoUrl: string): Promise<Buffer> {
  const host = (() => {
    try {
      return new URL(videoUrl).host;
    } catch {
      return "invalid-url";
    }
  })();
  console.log("[clip-source] downloading source from host:", host);
  const response = await fetch(videoUrl);
  console.log("[clip-source] download response:", response.status, response.headers.get("content-type") || "unknown");
  if (!response.ok) {
    throw new Error(`Failed to download clip source: HTTP ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function withTempVideoPaths<T>(
  input: Buffer,
  run: (inPath: string, outPath: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "clip-source-"));
  const inPath = join(dir, "input.mp4");
  const outPath = join(dir, "output.mp4");

  try {
    await writeFile(inPath, input);
    return await run(inPath, outPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function probeDurationSecondsFromPath(inPath: string, label = inPath): Promise<number> {
  const stderr = await probeWithFfmpeg(inPath);
  const duration = parseDurationSec(stderr);
  if (duration === null || !Number.isFinite(duration) || duration <= 0) {
    throw new Error(`ffmpeg returned invalid duration for ${label}: ${stderr.slice(-500)}`);
  }
  return duration;
}

async function hasAudioStreamAtPath(inPath: string): Promise<boolean> {
  const stderr = await probeWithFfmpeg(inPath);
  return /Stream #\d+:\d+.*Audio:/i.test(stderr);
}

async function runFfmpegPadFromPath(
  inPath: string,
  outPath: string,
  padSeconds: number,
  hasAudioStream: boolean,
): Promise<Buffer> {
  const padArg = padSeconds.toFixed(3);
  const args = hasAudioStream
    ? [
        "-y",
        "-i",
        inPath,
        "-vf",
        `tpad=stop_mode=clone:stop_duration=${padArg}`,
        "-af",
        `apad=pad_dur=${padArg}`,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "-shortest",
        "-movflags",
        "+faststart",
        outPath,
      ]
    : [
        "-y",
        "-i",
        inPath,
        "-f",
        "lavfi",
        "-i",
        "anullsrc=channel_layout=stereo:sample_rate=48000",
        "-vf",
        `tpad=stop_mode=clone:stop_duration=${padArg}`,
        "-af",
        `apad=pad_dur=${padArg}`,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "-shortest",
        "-movflags",
        "+faststart",
        outPath,
      ];

  await runCommand(FFMPEG, args);

  const output = await readFile(outPath);
  if (!output.length) {
    throw new Error("ffmpeg produced an empty padded video");
  }
  return output;
}

function videoFilterForAspect(aspectRatio: "9:16" | "1:1" | "16:9"): string {
  if (aspectRatio === "16:9") {
    return "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720";
  }
  if (aspectRatio === "1:1") {
    return "scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080";
  }
  return "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280";
}

async function runFfmpegSegmentFromPath(
  inPath: string,
  outPath: string,
  startSeconds: number,
  durationSeconds: number,
  hasAudioStream: boolean,
  aspectRatio: "9:16" | "1:1" | "16:9",
): Promise<void> {
  const common = [
    "-y",
    "-ss",
    startSeconds.toFixed(3),
    "-i",
    inPath,
    "-t",
    durationSeconds.toFixed(3),
  ];
  const args = hasAudioStream
    ? [
        ...common,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-vf",
        videoFilterForAspect(aspectRatio),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        outPath,
      ]
    : [
        ...common,
        "-f",
        "lavfi",
        "-i",
        "anullsrc=channel_layout=stereo:sample_rate=48000",
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-vf",
        videoFilterForAspect(aspectRatio),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-shortest",
        "-movflags",
        "+faststart",
        outPath,
      ];

  await runCommand(FFMPEG, args);
}

async function probeWithFfmpeg(inPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, ["-hide_banner", "-i", inPath], { stdio: ["ignore", "ignore", "pipe"] });
    const stderrChunks: Buffer[] = [];

    child.stderr.on("data", (chunk) => {
      stderrChunks.push(Buffer.from(chunk));
    });
    child.on("error", reject);
    child.on("close", () => {
      resolve(Buffer.concat(stderrChunks).toString("utf8"));
    });
  });
}

async function runCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on("data", (chunk) => {
      stdoutChunks.push(Buffer.from(chunk));
    });
    child.stderr.on("data", (chunk) => {
      stderrChunks.push(Buffer.from(chunk));
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        reject(new Error(`${command} is not available on PATH`));
        return;
      }
      reject(error);
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve(Buffer.concat(stdoutChunks).toString("utf8"));
        return;
      }

      const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
      reject(new Error(`${command} exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
}
