import { cleanup, downloadToTemp, probeLocalDurationSec, runFfmpeg, tempPath, uploadFileToFal } from "@/lib/ffmpeg-core";

export interface PrepareClipSourceWindowsArgs {
  videoUrl: string;
  windowCount: number;
  minWindowSeconds?: number;
}

function sourceWindowStarts(totalSec: number, windowSec: number, count: number): number[] {
  if (count <= 1) return [0];
  const latestStart = Math.max(0, totalSec - windowSec);
  return Array.from({ length: count }, (_, index) => {
    const ratio = index / (count - 1);
    return Math.max(0, Math.floor(latestStart * ratio));
  });
}

// Prepare non-overlapping source windows for HeyGen to analyze. These are NOT
// final user-facing clips; they are only a way to force legacy HeyGen clipping to
// look at different parts of the source instead of returning the same highlight.
export async function prepareClipSourceWindows(args: PrepareClipSourceWindowsArgs): Promise<string[]> {
  const count = Math.max(1, Math.min(10, Math.round(args.windowCount || 1)));
  if (count === 1) return [args.videoUrl];

  const src = await downloadToTemp(args.videoUrl, "mp4");
  const outputs: string[] = [];
  try {
    const totalSec = (await probeLocalDurationSec(src)) ?? 0;
    if (!Number.isFinite(totalSec) || totalSec <= 0) return Array.from({ length: count }, () => args.videoUrl);

    const minWindowSeconds = Math.max(30, Math.round(args.minWindowSeconds || 30));
    const windowSec = Math.max(minWindowSeconds, Math.floor(totalSec / count));
    const starts = sourceWindowStarts(totalSec, windowSec, count);
    const urls: string[] = [];

    for (const start of starts) {
      const out = tempPath("mp4");
      outputs.push(out);
      const result = await runFfmpeg([
        "-y", "-loglevel", "error",
        "-ss", String(start),
        "-i", src,
        "-t", String(windowSec),
        "-map", "0:v:0",
        "-map", "0:a:0?",
        "-vf", "setsar=1",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-ar", "44100",
        "-ac", "2",
        "-movflags", "+faststart",
        out,
      ]);
      if (result.code !== 0) {
        throw new Error(`prepare clip source window failed: ${result.stderr.slice(-400)}`);
      }
      urls.push(await uploadFileToFal(out, "video/mp4"));
    }
    return urls;
  } finally {
    cleanup(src, ...outputs);
  }
}
