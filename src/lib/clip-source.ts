import { fal } from "@fal-ai/client";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

fal.config({ credentials: process.env.FAL_KEY });

const MIN_CLIP_SOURCE_DURATION_SECONDS = 30;

export interface PreparedClipSource {
  sourceUrl: string;
  originalDurationSeconds: number;
  preparedDurationSeconds: number;
  prepared: boolean;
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
  const response = await fetch(videoUrl);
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
  const stdout = await runCommand("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    inPath,
  ]);
  const duration = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`ffprobe returned invalid duration for ${label}`);
  }
  return duration;
}

async function hasAudioStreamAtPath(inPath: string): Promise<boolean> {
  const stdout = await runCommand("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=index",
    "-of",
    "csv=p=0",
    inPath,
  ]);
  return stdout.trim().length > 0;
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

  await runCommand("ffmpeg", args);

  const output = await readFile(outPath);
  if (!output.length) {
    throw new Error("ffmpeg produced an empty padded video");
  }
  return output;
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
