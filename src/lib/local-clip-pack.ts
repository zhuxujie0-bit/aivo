import { promises as fs } from "fs";
import { cleanup, downloadToTemp, probeLocalDurationSec, runFfmpeg, tempPath, uploadFileToFal } from "@/lib/ffmpeg-core";
import type { ClipResult } from "@/lib/heygen";

export interface GenerateLocalClipPackArgs {
  videoUrl: string;
  clipCount: number;
  durationType?: string;
  aspectRatio?: "portrait" | "landscape" | "square";
  title?: string;
}

export interface SmartClipWindow {
  start: number;
  end: number;
  label: string;
}

function targetSize(aspectRatio: GenerateLocalClipPackArgs["aspectRatio"]): { width: number; height: number; label: string } {
  if (aspectRatio === "landscape") return { width: 1920, height: 1080, label: "landscape" };
  if (aspectRatio === "square") return { width: 1080, height: 1080, label: "square" };
  return { width: 1080, height: 1920, label: "portrait" };
}

function desiredClipSeconds(durationType?: string): number {
  if (durationType === "60") return 60;
  if (durationType === "180") return 180;
  if (durationType === "long") return 240;
  return 30;
}

async function hasAudio(file: string): Promise<boolean> {
  const { stderr } = await runFfmpeg(["-hide_banner", "-i", file]);
  return /Stream #\d+:\d+.*: Audio:/.test(stderr);
}

async function sceneChangeTimes(file: string): Promise<number[]> {
  const result = await runFfmpeg([
    "-hide_banner",
    "-i", file,
    "-vf", "select=gt(scene\\,0.22),showinfo",
    "-an",
    "-f", "null",
    "-",
  ]);
  const times = [...result.stderr.matchAll(/pts_time:([0-9.]+)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n >= 0);
  return [...new Set(times.map((n) => Math.round(n * 10) / 10))];
}

async function audioEnergySamples(file: string, totalSec: number): Promise<number[]> {
  const raw = tempPath("s16le");
  try {
    const result = await runFfmpeg([
      "-y", "-loglevel", "error",
      "-i", file,
      "-vn",
      "-ac", "1",
      "-ar", "10",
      "-f", "s16le",
      raw,
    ]);
    if (result.code !== 0) return [];

    const buf = await fs.readFile(raw);
    const samples: number[] = [];
    for (let offset = 0; offset + 1 < buf.length; offset += 2) {
      samples.push(Math.abs(buf.readInt16LE(offset)) / 32768);
    }
    const expected = Math.max(1, Math.ceil(totalSec * 10));
    return samples.slice(0, expected);
  } catch {
    return [];
  } finally {
    cleanup(raw);
  }
}

function averageEnergy(samples: number[], start: number, duration: number): number {
  if (samples.length === 0) return 0;
  const from = Math.max(0, Math.floor(start * 10));
  const to = Math.min(samples.length, Math.ceil((start + duration) * 10));
  if (to <= from) return 0;
  let sum = 0;
  let sumSq = 0;
  for (let i = from; i < to; i += 1) {
    sum += samples[i];
    sumSq += samples[i] * samples[i];
  }
  const avg = sum / (to - from);
  const variance = Math.max(0, sumSq / (to - from) - avg * avg);
  return avg + Math.sqrt(variance) * 0.35;
}

function pickSmartStarts(totalSec: number, clipLenSec: number, count: number, scenes: number[], energy: number[]): number[] {
  const latestStart = Math.max(0, totalSec - clipLenSec);
  if (count <= 1) return [0];
  if (latestStart <= 0) {
    return Array.from({ length: count }, (_, index) => {
      const spread = Math.max(0, totalSec - Math.min(totalSec, 3));
      return Math.max(0, Math.floor((spread * index) / Math.max(1, count - 1)));
    });
  }

  const step = Math.max(2, Math.min(8, Math.floor(clipLenSec / 4)));
  const candidates: Array<{ start: number; score: number }> = [];
  for (let start = 0; start <= latestStart; start += step) {
    const sceneScore = scenes.filter((t) => t >= start && t < start + clipLenSec).length;
    const hookSceneScore = scenes.filter((t) => t >= start && t < start + Math.min(8, clipLenSec)).length * 0.7;
    const audioScore = averageEnergy(energy, start, clipLenSec) * 18;
    const position = latestStart === 0 ? 0 : start / latestStart;
    const positionScore = position > 0.08 && position < 0.92 ? 1.2 : 0;
    candidates.push({
      start,
      score: sceneScore * 1.6 + hookSceneScore + audioScore + positionScore,
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.start - b.start);
  const selected: number[] = [];
  const minGap = Math.max(clipLenSec * 0.8, 8);
  for (const candidate of candidates) {
    if (selected.every((start) => Math.abs(start - candidate.start) >= minGap)) {
      selected.push(candidate.start);
      if (selected.length >= count) break;
    }
  }
  for (const candidate of candidates) {
    if (selected.length >= count) break;
    if (!selected.includes(candidate.start)) selected.push(candidate.start);
  }
  while (selected.length < count) {
    const index = selected.length;
    selected.push(Math.floor((latestStart * index) / Math.max(1, count - 1)));
  }
  return selected.slice(0, count).sort((a, b) => a - b).map((n) => Math.max(0, Math.floor(n)));
}

export async function planSmartClipWindows(args: {
  videoUrl: string;
  clipCount: number;
  durationType?: string;
}): Promise<SmartClipWindow[]> {
  const count = Math.max(1, Math.min(10, Math.round(args.clipCount || 1)));
  const src = await downloadToTemp(args.videoUrl, "mp4");
  try {
    const totalSec = (await probeLocalDurationSec(src)) ?? desiredClipSeconds(args.durationType);
    const clipLenSec = desiredClipSeconds(args.durationType);
    const starts = quickClipStarts(totalSec, clipLenSec, count);
    return starts.map((start, index) => ({
      start,
      end: start + clipLenSec,
      label: `Smart highlight ${index + 1}`,
    }));
  } finally {
    cleanup(src);
  }
}

function quickClipStarts(totalSec: number, clipLenSec: number, count: number): number[] {
  const latestStart = Math.max(0, totalSec - clipLenSec);
  if (count <= 1 || latestStart <= 0) return Array.from({ length: count }, () => 0);
  const canAvoidOverlap = totalSec >= clipLenSec * count;
  if (canAvoidOverlap) {
    const slack = Math.max(0, totalSec - clipLenSec * count);
    const inset = Math.min(Math.floor(totalSec * 0.08), Math.floor(slack / 2));
    return Array.from({ length: count }, (_, index) => {
      const base = inset + index * clipLenSec;
      const extra = count === 1 ? 0 : Math.floor((slack - inset * 2) * (index / (count - 1)));
      return Math.max(0, Math.min(latestStart, base + Math.max(0, extra)));
    });
  }
  const usableFrom = 0;
  const usableTo = latestStart;
  return Array.from({ length: count }, (_, index) => {
    const ratio = count === 1 ? 0 : index / (count - 1);
    return Math.max(0, Math.floor(usableFrom + (usableTo - usableFrom) * ratio));
  });
}

export async function generateLocalClipPack(args: GenerateLocalClipPackArgs): Promise<ClipResult[]> {
  const count = Math.max(1, Math.min(10, Math.round(args.clipCount || 1)));
  const src = await downloadToTemp(args.videoUrl, "mp4");
  const outputs: string[] = [];

  try {
    const totalSec = (await probeLocalDurationSec(src)) ?? desiredClipSeconds(args.durationType);
    const clipLenSec = desiredClipSeconds(args.durationType);
    const audio = await hasAudio(src);
    const [scenes, energy] = await Promise.all([
      sceneChangeTimes(src).catch(() => []),
      audio ? audioEnergySamples(src, totalSec).catch(() => []) : Promise.resolve([]),
    ]);
    const starts = pickSmartStarts(totalSec, clipLenSec, count, scenes, energy);
    const size = targetSize(args.aspectRatio);
    const vf = [
      `scale=${size.width}:${size.height}:force_original_aspect_ratio=decrease`,
      `pad=${size.width}:${size.height}:(ow-iw)/2:(oh-ih)/2`,
      "setsar=1",
      "fps=30",
      // If the requested window reaches the end of the source, keep the last
      // frame so the exported clip still respects the user's chosen duration.
      `tpad=stop_mode=clone:stop_duration=${clipLenSec}`,
    ].join(",");

    const clips: ClipResult[] = [];
    for (let i = 0; i < starts.length; i += 1) {
      const out = tempPath("mp4");
      outputs.push(out);
      const outputArgs = audio
        ? [
          "-map", "0:v:0",
          "-map", "0:a:0",
          "-vf", vf,
          "-af", "apad",
          "-c:v", "libx264",
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-ar", "44100",
          "-ac", "2",
        ]
        : [
          "-map", "0:v:0",
          "-vf", vf,
          "-c:v", "libx264",
          "-pix_fmt", "yuv420p",
          "-an",
        ];
      const result = await runFfmpeg([
        "-y", "-loglevel", "error",
        "-ss", String(starts[i]),
        "-i", src,
        "-t", String(clipLenSec),
        ...outputArgs,
        "-movflags", "+faststart",
        out,
      ]);
      if (result.code !== 0) {
        throw new Error(`ffmpeg 剪辑第 ${i + 1} 条失败: ${result.stderr.slice(-400)}`);
      }
      const videoUrl = await uploadFileToFal(out, "video/mp4");
      clips.push({
        id: `local-${i + 1}`,
        status: "completed",
        durationSeconds: clipLenSec,
        aspectRatio: size.label,
        title: args.title?.trim()
          ? `${args.title.trim()} ${i + 1}`
          : `本地智能高光 ${i + 1}`,
        viralityScore: Math.max(60, 96 - i * 4),
        thumbnailUrl: "",
        videoUrl,
      });
    }
    return clips;
  } finally {
    cleanup(src, ...outputs);
  }
}
