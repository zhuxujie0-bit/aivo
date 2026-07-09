import { promises as fs } from "fs";
import OpenAI, { toFile } from "openai";
import { chatCompletionWithFallback } from "@/lib/llm";
import {
  cleanup,
  downloadToTemp,
  probeLocalDurationSec,
  runFfmpeg,
  tempPath,
  uploadFileToFal,
} from "@/lib/ffmpeg-core";
import type { ClipResult } from "@/lib/heygen";

export interface GenerateLocalClipPackArgs {
  videoUrl: string;
  clipCount: number;
  durationType?: string;
  aspectRatio?: "portrait" | "landscape" | "square";
  title?: string;
}

export interface GenerateLocalRemixClipPackArgs {
  videoUrls: string[];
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

interface TranscriptSegmentLite {
  start: number;
  end: number;
  text: string;
}

interface SourceAnalysis {
  src: string;
  totalSec: number;
  audio: boolean;
  scenes: number[];
  energy: number[];
  transcript: TranscriptSegmentLite[];
  sourceIndex: number;
}

interface HighlightSnippet {
  id: string;
  sourceIndex: number;
  start: number;
  end: number;
  duration: number;
  text: string;
  score: number;
  boundaryScore: number;
  hookScore: number;
  audioScore: number;
  sceneScore: number;
}

const OPENAI_DIRECT_BASE_URL = "https://api.openai.com/v1";
const OPENAI_TRANSCRIBE_MODEL = process.env.OPENAI_CLIP_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe";

let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI {
  return (_openai ??= new OpenAI({
    apiKey: process.env.OPENAI_AUDIO_API_KEY || process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_AUDIO_BASE_URL || OPENAI_DIRECT_BASE_URL,
  }));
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

function snippetSecondsForTarget(targetSec: number): number {
  if (targetSec >= 180) return 11;
  if (targetSec >= 60) return 6;
  return 4.2;
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function punctuationBonus(text: string): number {
  return /[。！？.!?…]$/.test(text.trim()) ? 1.25 : /[,，;；:：]$/.test(text.trim()) ? 0.55 : 0.1;
}

function hookBonus(text: string): number {
  const t = text.toLowerCase();
  let score = 0;
  if (/(现在|马上|终于|一定|必须|立刻|重点|先看|第一|最|马上看|直接|真的|原来|注意|别|为什么|how|best|must|look|watch|now)/.test(t)) score += 1;
  if (/[0-9一二三四五六七八九十][种个条点步秒]/.test(text)) score += 0.5;
  return score;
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

async function transcribeSegments(file: string): Promise<TranscriptSegmentLite[]> {
  const apiKey = process.env.OPENAI_AUDIO_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return [];
  try {
    const bytes = await fs.readFile(file);
    const upload = await toFile(bytes, "clip-source.mp4");
    const res = await getOpenAI().audio.transcriptions.create({
      file: upload,
      model: OPENAI_TRANSCRIBE_MODEL,
      response_format: "verbose_json",
      timestamp_granularities: ["segment"],
    });
    return (res.segments || [])
      .map((segment) => ({
        start: Number(segment.start) || 0,
        end: Number(segment.end) || 0,
        text: normalizeText(segment.text || ""),
      }))
      .filter((segment) => segment.end > segment.start && segment.text);
  } catch (error) {
    console.warn("[local-clip-pack] transcription failed:", error instanceof Error ? error.message : String(error));
    return [];
  }
}

async function analyzeSource(src: string, sourceIndex: number): Promise<SourceAnalysis> {
  const totalSec = (await probeLocalDurationSec(src)) ?? 30;
  const audio = await hasAudio(src);
  const [scenes, energy, transcript] = await Promise.all([
    sceneChangeTimes(src).catch(() => []),
    audio ? audioEnergySamples(src, totalSec).catch(() => []) : Promise.resolve([]),
    transcribeSegments(src),
  ]);
  return { src, totalSec, audio, scenes, energy, transcript, sourceIndex };
}

function countScenes(scenes: number[], start: number, end: number): number {
  return scenes.filter((time) => time >= start && time < end).length;
}

function quickClipStarts(totalSec: number, clipLenSec: number, count: number): number[] {
  const latestStart = Math.max(0, totalSec - clipLenSec);
  if (count <= 1 || latestStart <= 0) return Array.from({ length: count }, () => 0);
  return Array.from({ length: count }, (_, index) => Math.floor((latestStart * index) / Math.max(1, count - 1)));
}

function buildTranscriptSnippets(analysis: SourceAnalysis, targetSec: number): HighlightSnippet[] {
  const snippets: HighlightSnippet[] = [];
  const ideal = snippetSecondsForTarget(targetSec);
  const minDuration = Math.max(2.8, ideal * 0.72);
  const maxDuration = Math.max(minDuration + 1.2, ideal * 1.6);
  const segments = analysis.transcript;

  for (let startIndex = 0; startIndex < segments.length; startIndex += 1) {
    let text = "";
    for (let endIndex = startIndex; endIndex < Math.min(segments.length, startIndex + 5); endIndex += 1) {
      const start = segments[startIndex].start;
      const end = segments[endIndex].end;
      const duration = end - start;
      text = normalizeText([text, segments[endIndex].text].filter(Boolean).join(" "));
      if (duration < minDuration) continue;
      if (duration > maxDuration) break;
      const boundaryScore = punctuationBonus(segments[endIndex].text);
      const hookScore = hookBonus(text);
      const audioScore = averageEnergy(analysis.energy, start, duration) * 14;
      const sceneScore = countScenes(analysis.scenes, start, end) * 1.15;
      const densityScore = Math.min(3, text.length / 28);
      const durationFit = 1.2 - Math.abs(duration - ideal) / Math.max(ideal, 1);
      const score = boundaryScore * 2.6 + hookScore * 1.8 + audioScore + sceneScore + densityScore + durationFit;
      snippets.push({
        id: `s${analysis.sourceIndex}-${startIndex}-${endIndex}`,
        sourceIndex: analysis.sourceIndex,
        start,
        end,
        duration,
        text,
        score,
        boundaryScore,
        hookScore,
        audioScore,
        sceneScore,
      });
    }
  }

  return snippets;
}

function buildFallbackSnippets(analysis: SourceAnalysis, targetSec: number): HighlightSnippet[] {
  const snippets: HighlightSnippet[] = [];
  const duration = snippetSecondsForTarget(targetSec);
  const starts = quickClipStarts(Math.max(duration, analysis.totalSec), duration, Math.max(6, Math.floor(analysis.totalSec / Math.max(4, duration))));
  for (const start of starts) {
    const end = Math.min(analysis.totalSec, start + duration);
    const actualDuration = Math.max(1.8, end - start);
    const audioScore = averageEnergy(analysis.energy, start, actualDuration) * 14;
    const sceneScore = countScenes(analysis.scenes, start, end) * 1.4;
    snippets.push({
      id: `f${analysis.sourceIndex}-${Math.round(start * 10)}`,
      sourceIndex: analysis.sourceIndex,
      start,
      end,
      duration: actualDuration,
      text: "",
      score: audioScore + sceneScore + (start > 2 ? 0.3 : 0),
      boundaryScore: 0.25,
      hookScore: 0,
      audioScore,
      sceneScore,
    });
  }
  return snippets;
}

function dedupeSnippets(snippets: HighlightSnippet[]): HighlightSnippet[] {
  const sorted = [...snippets].sort((a, b) => b.score - a.score || a.start - b.start);
  const selected: HighlightSnippet[] = [];
  for (const snippet of sorted) {
    const overlaps = selected.some((picked) => {
      if (picked.sourceIndex !== snippet.sourceIndex) return false;
      return Math.max(picked.start, snippet.start) < Math.min(picked.end, snippet.end) - 0.8;
    });
    if (!overlaps) selected.push(snippet);
  }
  return selected;
}

function parseSelectedIds(text: string): string[] {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]) as { selected?: unknown };
    return Array.isArray(parsed.selected)
      ? parsed.selected.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

async function rerankSnippetsWithLlm(
  snippets: HighlightSnippet[],
  targetSec: number,
  desiredCount: number,
): Promise<HighlightSnippet[]> {
  const pool = snippets.slice(0, Math.min(18, Math.max(desiredCount * 4, 10)));
  if (pool.length <= desiredCount) return pool;
  try {
    const brief = pool.map((snippet) => ({
      id: snippet.id,
      sourceIndex: snippet.sourceIndex,
      start: Number(snippet.start.toFixed(1)),
      end: Number(snippet.end.toFixed(1)),
      duration: Number(snippet.duration.toFixed(1)),
      transcript: snippet.text.slice(0, 120),
      score: Number(snippet.score.toFixed(2)),
      boundary: Number(snippet.boundaryScore.toFixed(2)),
      hook: Number(snippet.hookScore.toFixed(2)),
    }));
    const response = await chatCompletionWithFallback({
      messages: [
        {
          role: "system",
          content:
            "你是短视频高光剪辑策划。请从候选片段里挑出最适合做高光混剪的片段。优先级：1. 片段语义完整，不能半句话切断；2. 有信息密度或情绪峰值；3. 片段之间尽量不重复；4. 适合用渐变转场拼成一条完整短视频。只输出 JSON：{\"selected\":[\"id1\",\"id2\"]}",
        },
        {
          role: "user",
          content: JSON.stringify({
            target_seconds: targetSec,
            desired_count: desiredCount,
            candidates: brief,
          }),
        },
      ],
      max_completion_tokens: 500,
    });
    const selectedIds = parseSelectedIds(response.choices[0]?.message?.content || "");
    if (!selectedIds.length) return pool;
    const picked = selectedIds
      .map((id) => pool.find((snippet) => snippet.id === id))
      .filter((snippet): snippet is HighlightSnippet => !!snippet);
    const remainder = pool.filter((snippet) => !picked.some((selected) => selected.id === snippet.id));
    return [...picked, ...remainder];
  } catch (error) {
    console.warn("[local-clip-pack] LLM rerank failed:", error instanceof Error ? error.message : String(error));
    return pool;
  }
}

function buildMontagePlan(
  ranked: HighlightSnippet[],
  targetSec: number,
  variantIndex: number,
  remixMode: boolean,
): HighlightSnippet[] {
  const transitionSec = 0.45;
  const desiredCount = targetSec >= 180 ? 10 : targetSec >= 60 ? 8 : 6;
  const ordered = [...ranked].sort((a, b) => b.score - a.score);
  const rotated = ordered.slice(variantIndex).concat(ordered.slice(0, variantIndex));
  const selected: HighlightSnippet[] = [];
  let rawDuration = 0;
  let lastSource = -1;

  for (const snippet of rotated) {
    if (selected.length >= desiredCount) break;
    if (!remixMode) {
      const overlaps = selected.some((picked) => picked.sourceIndex === snippet.sourceIndex
        && Math.max(picked.start, snippet.start) < Math.min(picked.end, snippet.end) - 0.8);
      if (overlaps) continue;
    } else if (lastSource === snippet.sourceIndex && ordered.some((item) => item.sourceIndex !== lastSource)) {
      continue;
    }
    selected.push(snippet);
    rawDuration += snippet.duration;
    lastSource = snippet.sourceIndex;
    const effectiveDuration = rawDuration - Math.max(0, selected.length - 1) * transitionSec;
    if (effectiveDuration >= targetSec) break;
  }

  if (!selected.length) return [];
  const byTime = [...selected].sort((a, b) => a.start - b.start || a.sourceIndex - b.sourceIndex);
  return remixMode ? selected : byTime;
}

async function renderSnippetClip(
  src: string,
  audio: boolean,
  snippet: HighlightSnippet,
  size: { width: number; height: number },
): Promise<string> {
  const out = tempPath("mp4");
  const vf = [
    `scale=${size.width}:${size.height}:force_original_aspect_ratio=decrease`,
    `pad=${size.width}:${size.height}:(ow-iw)/2:(oh-ih)/2`,
    "setsar=1",
    "fps=30",
  ].join(",");
  const common = [
    "-y", "-loglevel", "error",
    "-ss", String(Math.max(0, snippet.start)),
    "-i", src,
    "-t", String(Math.max(1, snippet.duration)),
  ];
  const args = audio
    ? [
      ...common,
      "-map", "0:v:0",
      "-map", "0:a:0?",
      "-vf", vf,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-ar", "44100",
      "-ac", "2",
      "-movflags", "+faststart",
      out,
    ]
    : [
      ...common,
      "-f", "lavfi",
      "-i", "anullsrc=r=44100:cl=stereo",
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-vf", vf,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-shortest",
      "-movflags", "+faststart",
      out,
    ];
  const result = await runFfmpeg(args);
  if (result.code !== 0) {
    cleanup(out);
    throw new Error(`ffmpeg render snippet failed: ${result.stderr.slice(-400)}`);
  }
  return out;
}

async function concatSnippetFiles(
  parts: string[],
  output: string,
  targetSec: number,
  transitionSec = 0.45,
): Promise<void> {
  if (parts.length === 0) throw new Error("no parts to concat");
  if (parts.length === 1) {
    const result = await runFfmpeg([
      "-y", "-loglevel", "error",
      "-i", parts[0],
      "-t", String(targetSec),
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-movflags", "+faststart",
      output,
    ]);
    if (result.code !== 0) throw new Error(`single clip finalize failed: ${result.stderr.slice(-400)}`);
    return;
  }

  const durations = await Promise.all(parts.map((part) => probeLocalDurationSec(part).then((sec) => sec || 0)));
  const args: string[] = ["-y", "-loglevel", "error"];
  parts.forEach((part) => args.push("-i", part));
  const filters: string[] = [];

  let currentVideo = "[0:v]";
  let currentAudio = "[0:a]";
  let cumulative = durations[0];
  for (let index = 1; index < parts.length; index += 1) {
    const videoOut = index === parts.length - 1 ? "[vout]" : `[vxf${index}]`;
    const audioOut = index === parts.length - 1 ? "[aout]" : `[axf${index}]`;
    const offset = Math.max(0.1, cumulative - transitionSec);
    filters.push(`${currentVideo}[${index}:v]xfade=transition=fade:duration=${transitionSec}:offset=${offset}${videoOut}`);
    filters.push(`${currentAudio}[${index}:a]acrossfade=d=${transitionSec}:o=1${audioOut}`);
    currentVideo = videoOut;
    currentAudio = audioOut;
    cumulative += durations[index] - transitionSec;
  }

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]",
    "-map", "[aout]",
    "-t", String(targetSec),
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-movflags", "+faststart",
    output,
  );
  const result = await runFfmpeg(args);
  if (result.code !== 0) throw new Error(`concat highlight montage failed: ${result.stderr.slice(-400)}`);
}

async function buildHighlightMontages(
  analyses: SourceAnalysis[],
  clipCount: number,
  durationType: string | undefined,
  aspectRatio: GenerateLocalClipPackArgs["aspectRatio"],
  title: string | undefined,
  remixMode: boolean,
): Promise<ClipResult[]> {
  const targetSec = desiredClipSeconds(durationType);
  const size = targetSize(aspectRatio);
  const allSnippets = dedupeSnippets(
    analyses.flatMap((analysis) => {
      const transcriptSnippets = buildTranscriptSnippets(analysis, targetSec);
      return transcriptSnippets.length ? transcriptSnippets : buildFallbackSnippets(analysis, targetSec);
    }),
  );
  const desiredSnippetCount = targetSec >= 180 ? 10 : targetSec >= 60 ? 8 : 6;
  const ranked = await rerankSnippetsWithLlm(allSnippets, targetSec, desiredSnippetCount);
  const clips: ClipResult[] = [];
  const tempOutputs: string[] = [];

  try {
    for (let index = 0; index < clipCount; index += 1) {
      const plan = buildMontagePlan(ranked, targetSec, index, remixMode);
      if (!plan.length) throw new Error("未选出可用高光片段");
      const rendered = await Promise.all(plan.map((snippet) => {
        const analysis = analyses.find((item) => item.sourceIndex === snippet.sourceIndex);
        if (!analysis) throw new Error(`missing source for snippet ${snippet.id}`);
        return renderSnippetClip(analysis.src, analysis.audio, snippet, size);
      }));
      tempOutputs.push(...rendered);
      const merged = tempPath("mp4");
      tempOutputs.push(merged);
      await concatSnippetFiles(rendered, merged, targetSec);
      const videoUrl = await uploadFileToFal(merged, "video/mp4");
      clips.push({
        id: `local-${index + 1}`,
        status: "completed",
        durationSeconds: targetSec,
        aspectRatio: size.label,
        title: title?.trim() ? `${title.trim()} ${index + 1}` : `本地高光混剪 ${index + 1}`,
        viralityScore: Math.max(62, 94 - index * 4),
        thumbnailUrl: "",
        videoUrl,
      });
    }
    return clips;
  } finally {
    cleanup(...tempOutputs);
  }
}

export async function planSmartClipWindows(args: {
  videoUrl: string;
  clipCount: number;
  durationType?: string;
}): Promise<SmartClipWindow[]> {
  const count = Math.max(1, Math.min(10, Math.round(args.clipCount || 1)));
  const src = await downloadToTemp(args.videoUrl, "mp4");
  try {
    const analysis = await analyzeSource(src, 0);
    const targetSec = desiredClipSeconds(args.durationType);
    const snippets = dedupeSnippets(
      buildTranscriptSnippets(analysis, targetSec).length
        ? buildTranscriptSnippets(analysis, targetSec)
        : buildFallbackSnippets(analysis, targetSec),
    );
    const ranked = await rerankSnippetsWithLlm(snippets, targetSec, Math.min(8, count * 2));
    return ranked.slice(0, count).map((snippet, index) => ({
      start: Number(snippet.start.toFixed(2)),
      end: Number(snippet.end.toFixed(2)),
      label: snippet.text || `Smart highlight ${index + 1}`,
    }));
  } finally {
    cleanup(src);
  }
}

export async function generateLocalClipPack(args: GenerateLocalClipPackArgs): Promise<ClipResult[]> {
  const count = Math.max(1, Math.min(10, Math.round(args.clipCount || 1)));
  const src = await downloadToTemp(args.videoUrl, "mp4");
  try {
    const analysis = await analyzeSource(src, 0);
    return await buildHighlightMontages([analysis], count, args.durationType, args.aspectRatio, args.title, false);
  } finally {
    cleanup(src);
  }
}

export async function generateLocalRemixClipPack(args: GenerateLocalRemixClipPackArgs): Promise<ClipResult[]> {
  const urls = args.videoUrls.filter((url) => typeof url === "string" && url.startsWith("http"));
  if (urls.length < 2) throw new Error("多短视频混剪至少需要 2 个素材");
  const count = Math.max(1, Math.min(10, Math.round(args.clipCount || 1)));
  const sources = await Promise.all(urls.map((url) => downloadToTemp(url, "mp4")));
  try {
    const analyses = await Promise.all(sources.map((src, index) => analyzeSource(src, index)));
    return await buildHighlightMontages(analyses, count, args.durationType, args.aspectRatio, args.title, true);
  } finally {
    cleanup(...sources);
  }
}
