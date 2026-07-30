// ── Shared ffmpeg plumbing ───────────────────────────────────────────────────
//
// Shared bundled-ffmpeg primitives for server-side media analysis. Keeping the
// binary lookup in one module avoids depending on a system ffmpeg install.
//
// Key gotchas preserved from the original:
//   · `ffmpeg-static`'s exported path is computed from its module __dirname; if
//     Next bundles the route that path points next to the bundled file and
//     `spawn` ENOENTs. So we probe several candidates and fall back to $PATH.
//   · ffmpeg is NEVER pointed at a remote URL — the fal CDN rejects ffmpeg's own
//     HTTP fetch. Download with Node's fetch first, then run ffmpeg on the LOCAL
//     file. fal.storage is used purely to HOST the result.

import { spawn } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import ffmpegPath from "ffmpeg-static";
import { fal } from "@fal-ai/client";
import sharp from "sharp";

// ffmpeg-static can resolve to a missing binary on macOS after a partial npm
// install. Resolve the installer's platform package directly rather than
// requiring its dynamically-loaded entry point, which Turbopack cannot bundle.
const ffmpegInstallerPath = path.join(
  process.cwd(),
  "node_modules",
  "@ffmpeg-installer",
  `${process.platform}-${process.arch}`,
  process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
);

fal.config({ credentials: process.env.FAL_KEY });

function probe(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    let p;
    try {
      p = spawn(bin, ["-version"], { stdio: "ignore" });
    } catch {
      resolve(false);
      return;
    }
    p.on("error", () => resolve(false));
    p.on("close", (code) => resolve(code === 0));
  });
}

async function resolveFfmpeg(): Promise<string> {
  const candidates = [
    ffmpegPath as unknown as string,
    ffmpegInstallerPath,
    path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "ffmpeg",
  ].filter((p): p is string => typeof p === "string" && p.length > 0);
  for (const c of candidates) {
    if (await probe(c)) return c;
  }
  throw new Error("找不到可用的 ffmpeg —— 服务器需安装系统 ffmpeg 或提供可执行的 ffmpeg-static");
}

let ffmpegPromise: Promise<string> | null = null;
async function getFfmpeg(): Promise<string> {
  if (!ffmpegPromise) ffmpegPromise = resolveFfmpeg();
  return ffmpegPromise;
}

// Run ffmpeg; resolve with {code, stderr} regardless of exit status (a probe runs
// ffmpeg with no output file, which exits non-zero by design but still prints the
// duration to stderr). Rejects only if the binary can't be spawned.
export function runFfmpeg(args: string[]): Promise<{ code: number | null; stderr: string }> {
  return getFfmpeg().then((FFMPEG) => new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    p.stderr.on("data", (d) => { stderr += d.toString(); });
    p.on("error", reject);
    p.on("close", (code) => resolve({ code, stderr }));
  }));
}

export function parseDurationSec(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const total = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

/** Local-file media duration in seconds via ffmpeg. Null if unreadable. */
export async function probeLocalDurationSec(file: string): Promise<number | null> {
  try {
    const { stderr } = await runFfmpeg(["-hide_banner", "-i", file]);
    return parseDurationSec(stderr);
  } catch {
    return null;
  }
}

// Download a (fal CDN or other public) url to a temp file via Node fetch — NOT
// ffmpeg, which the CDN rejects. `ext` is the file extension (no dot), e.g. "mp4"
// / "mp3". Returns the temp path; caller MUST unlink it.
export interface DownloadToTempOptions {
  /** Receives streamed byte progress when the upstream exposes a response body. */
  onProgress?: (receivedBytes: number, totalBytes: number | null) => void;
  /** Prevent an unreachable media host from pinning a deferred job forever. */
  timeoutMs?: number;
}

const DEFAULT_DOWNLOAD_TIMEOUT_MS = 180_000;

export async function downloadToTemp(
  url: string,
  ext: string,
  options: DownloadToTempOptions = {},
): Promise<string> {
  const controller = new AbortController();
  const timeoutMs = Math.max(1_000, options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS);
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const tmp = path.join(os.tmpdir(), `ffcore-${randomUUID()}.${ext}`);

  try {
    let res: Response;
    try {
      res = await fetch(url, { signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(`download timed out after ${Math.round(timeoutMs / 1_000)}s`);
      }
      throw error;
    }
    if (!res.ok) throw new Error(`download failed ${res.status}`);

    const contentLength = Number(res.headers.get("content-length"));
    const totalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null;

    if (!res.body) {
      const buf = Buffer.from(await res.arrayBuffer());
      options.onProgress?.(buf.length, totalBytes ?? buf.length);
      await fs.writeFile(tmp, buf);
      return tmp;
    }

    const handle = await fs.open(tmp, "w");
    let receivedBytes = 0;
    try {
      const reader = res.body.getReader();
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        if (!next.value) continue;
        const chunk = Buffer.from(next.value);
        await handle.write(chunk);
        receivedBytes += chunk.length;
        options.onProgress?.(receivedBytes, totalBytes);
      }
    } finally {
      await handle.close();
    }
    return tmp;
  } catch (error) {
    await fs.unlink(tmp).catch(() => {});
    if (controller.signal.aborted) {
      throw new Error(`download timed out after ${Math.round(timeoutMs / 1_000)}s`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// Upload a local file to fal.storage and return its public https url.
export async function uploadFileToFal(file: string, mime: string): Promise<string> {
  const buf = await fs.readFile(file);
  const blob = new Blob([new Uint8Array(buf)], { type: mime });
  return await fal.storage.upload(blob);
}

/**
 * Extract a lightweight still image for cards that preview a rendered video.
 * Keeping the poster separate prevents the result page from downloading an
 * entire MP4 merely to paint its first frame.
 */
export async function createVideoPoster(source: string, output: string): Promise<void> {
  const png = `${output}.${randomUUID()}.png`;
  try {
    const result = await runFfmpeg([
      "-y",
      "-loglevel", "error",
      "-ss", "0.5",
      "-i", source,
      "-frames:v", "1",
      "-vf", "scale=w='min(480,iw)':h=-2:flags=lanczos",
      "-c:v", "png",
      png,
    ]);
    if (result.code !== 0) {
      throw new Error(`video poster extraction failed: ${result.stderr.slice(-400)}`);
    }
    await sharp(png).webp({ quality: 72, effort: 4 }).toFile(output);
  } finally {
    await fs.unlink(png).catch(() => {});
  }
}

/** Make a unique temp path in the OS tmp dir with the given extension (no dot). */
export function tempPath(ext: string): string {
  return path.join(os.tmpdir(), `ffcore-out-${randomUUID()}.${ext}`);
}

/** Best-effort unlink; never throws. */
export function cleanup(...files: Array<string | null | undefined>): void {
  for (const f of files) {
    if (f) fs.unlink(f).catch(() => {});
  }
}
