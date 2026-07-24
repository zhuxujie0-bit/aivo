import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

export class FfmpegUnavailableError extends Error {
  constructor() {
    super("ffmpeg_unavailable");
    this.name = "FfmpegUnavailableError";
  }
}

export function resolveFfmpegBinary(): string {
  const candidates = [
    ffmpegPath as unknown as string,
    path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].filter((candidate): candidate is string => (
    typeof candidate === "string" && candidate.length > 0
  ));

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) return candidate;
    } catch {
      // Keep trying the remaining candidates.
    }
  }
  return "ffmpeg";
}

export const FFMPEG_BIN = resolveFfmpegBinary();

export async function extractCloneAudioBuffer(input: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), "voiceclone-"));
  const inputPath = path.join(dir, "input");
  const outputPath = path.join(dir, "output.mp3");

  try {
    await writeFile(inputPath, input);
    await new Promise<void>((resolve, reject) => {
      const process = spawn(
        FFMPEG_BIN,
        [
          "-y",
          "-i",
          inputPath,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-codec:a",
          "libmp3lame",
          "-b:a",
          "96k",
          outputPath,
        ],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      let stderr = "";
      process.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      process.on("error", (error: NodeJS.ErrnoException) => {
        reject(
          error.code === "ENOENT"
            ? new FfmpegUnavailableError()
            : new Error(`ffmpeg 启动失败: ${error.message}`),
        );
      });
      process.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg 退出码 ${code}: ${stderr.slice(-400)}`));
      });
    });

    const output = await readFile(outputPath);
    if (!output.length) {
      throw new Error("ffmpeg 抽取的音频为空（视频可能没有音轨）");
    }
    return output;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
