import { promises as fs } from "fs";
import OpenAI, { toFile } from "openai";
import { chatCompletionWithFallback } from "@/lib/llm";
import {
  cleanup,
  createVideoPoster,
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
  onProgress?: (event: ClipProgressEvent) => void;
  uploadFile?: ClipOutputUploader;
  localSourcePath?: string;
}

export interface GenerateLocalRemixClipPackArgs {
  videoUrls: string[];
  clipCount: number;
  durationType?: string;
  aspectRatio?: "portrait" | "landscape" | "square";
  title?: string;
  onProgress?: (event: ClipProgressEvent) => void;
  uploadFile?: ClipOutputUploader;
  localSourcePaths?: string[];
}

export interface ClipProgressEvent {
  progress: number;
  phase: "downloading" | "analyzing" | "planning" | "rendering" | "validating" | "uploading";
  message: string;
}

type ClipOutputUploader = (file: string, mime: string) => Promise<string>;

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

function desiredSnippetCount(targetSec: number): number {
  const transitionSec = 0.45;
  const snippetSec = snippetSecondsForTarget(targetSec);
  return Math.max(2, Math.ceil((targetSec - transitionSec) / Math.max(1, snippetSec - transitionSec)));
}

function emitProgress(
  callback: ((event: ClipProgressEvent) => void) | undefined,
  progress: number,
  phase: ClipProgressEvent["phase"],
  message: string,
): void {
  callback?.({ progress: Math.max(0, Math.min(99, Math.round(progress))), phase, message });
}

function formatDownloadedMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadProgressMessage(label: string, receivedBytes: number, totalBytes: number | null): string {
  const received = formatDownloadedMegabytes(receivedBytes);
  if (!totalBytes) return `${label}（已下载 ${received}）`;
  return `${label}（已下载 ${received} / ${formatDownloadedMegabytes(totalBytes)}）`;
}

async function downloadRemixSources(
  urls: string[],
  onProgress: GenerateLocalRemixClipPackArgs["onProgress"],
): Promise<string[]> {
  const receivedBytes = urls.map(() => 0);
  const totalBytes = urls.map((): number | null => null);

  return Promise.all(urls.map((url, index) => downloadToTemp(url, "mp4", {
    onProgress: (received, total) => {
      receivedBytes[index] = received;
      totalBytes[index] = total;
      const knownTotal = totalBytes.every((value): value is number => value !== null)
        ? totalBytes.reduce((sum, value) => sum + value, 0)
        : 0;
      const totalReceived = receivedBytes.reduce((sum, value) => sum + value, 0);
      const fraction = knownTotal > 0 ? Math.min(1, totalReceived / knownTotal) : 0;
      emitProgress(
        onProgress,
        5 + fraction * 12,
        "downloading",
        downloadProgressMessage(`正在获取混剪素材 ${index + 1}/${urls.length}`, received, total),
      );
    },
  })));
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
  variantCount: number,
  remixMode: boolean,
): HighlightSnippet[] {
  const transitionSec = 0.45;
  const desiredCount = desiredSnippetCount(targetSec);
  const ordered = [...ranked].sort((a, b) => b.score - a.score);
  const step = Math.max(1, Math.floor(ordered.length / Math.max(1, variantCount)));
  const offset = (variantIndex * step) % Math.max(1, ordered.length);
  const rotated = ordered.slice(offset).concat(ordered.slice(0, offset));
  const selected: HighlightSnippet[] = [];
  let rawDuration = 0;
  let lastSource = -1;

  for (const snippet of rotated) {
    if (selected.length >= desiredCount) break;
    const overlaps = selected.some((picked) => picked.sourceIndex === snippet.sourceIndex
      && Math.max(picked.start, snippet.start) < Math.min(picked.end, snippet.end) - 0.8);
    if (overlaps) continue;
    if (remixMode && lastSource === snippet.sourceIndex && ordered.some((item) => item.sourceIndex !== lastSource)) {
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

function planFingerprint(plan: HighlightSnippet[]): string {
  return plan
    .map((snippet) => `${snippet.sourceIndex}:${snippet.start.toFixed(1)}-${snippet.end.toFixed(1)}`)
    .sort()
    .join("|");
}

async function validateRenderedClip(file: string, targetSec: number): Promise<number> {
  const stat = await fs.stat(file);
  if (stat.size < 32 * 1024) throw new Error("剪辑输出文件过小，无法作为有效视频");

  const probe = await runFfmpeg(["-hide_banner", "-i", file]);
  if (!/Stream #\d+:\d+.*: Video:/.test(probe.stderr)) {
    throw new Error("剪辑输出缺少视频轨道");
  }
  const duration = await probeLocalDurationSec(file);
  if (!duration || duration < targetSec - 1) {
    throw new Error(`剪辑输出时长不足：${duration?.toFixed(1) || 0}s，目标为 ${targetSec}s`);
  }

  const decode = await runFfmpeg([
    "-v", "error",
    "-i", file,
    "-map", "0:v:0",
    "-frames:v", "1",
    "-f", "null",
    "-",
  ]);
  if (decode.code !== 0) throw new Error(`剪辑输出无法解码：${decode.stderr.slice(-240)}`);

  const black = await runFfmpeg([
    "-hide_banner",
    "-i", file,
    "-vf", "blackdetect=d=0.5:pic_th=0.98:pix_th=0.10",
    "-an",
    "-f", "null",
    "-",
  ]);
  const blackSeconds = [...black.stderr.matchAll(/black_start:([0-9.]+) black_end:([0-9.]+)/g)]
    .reduce((sum, match) => sum + Math.max(0, Number(match[2]) - Number(match[1])), 0);
  if (blackSeconds >= duration * 0.95) {
    throw new Error("剪辑输出几乎全黑，已拒绝保存该结果");
  }
  return duration;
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
  onProgress?: (event: ClipProgressEvent) => void,
  uploadFile: ClipOutputUploader = uploadFileToFal,
): Promise<ClipResult[]> {
  const targetSec = desiredClipSeconds(durationType);
  const size = targetSize(aspectRatio);
  const allSnippets = dedupeSnippets(
    analyses.flatMap((analysis) => {
      const transcriptSnippets = buildTranscriptSnippets(analysis, targetSec);
      return transcriptSnippets.length ? transcriptSnippets : buildFallbackSnippets(analysis, targetSec);
    }),
  );
  const snippetsPerClip = desiredSnippetCount(targetSec);
  const ranked = await rerankSnippetsWithLlm(allSnippets, targetSec, snippetsPerClip * clipCount);
  const clips: ClipResult[] = [];
  const tempOutputs: string[] = [];
  const usedPlans = new Set<string>();

  try {
    for (let index = 0; index < clipCount; index += 1) {
      const plan = buildMontagePlan(ranked, targetSec, index, clipCount, remixMode);
      if (!plan.length) throw new Error("未选出可用高光片段");
      const effectiveDuration = plan.reduce((sum, snippet) => sum + snippet.duration, 0) - Math.max(0, plan.length - 1) * 0.45;
      if (effectiveDuration < targetSec - 1) {
        throw new Error(`素材不足以剪出 ${targetSec}s 成片，请补充更长的视频素材`);
      }
      if (remixMode && new Set(plan.map((snippet) => snippet.sourceIndex)).size < 2) {
        throw new Error("混剪结果必须同时包含至少两条素材");
      }
      const fingerprint = planFingerprint(plan);
      if (usedPlans.has(fingerprint)) {
        throw new Error("素材不足以产出多条不同的剪辑结果，请降低生成数量或补充素材");
      }
      usedPlans.add(fingerprint);

      const rendered: string[] = [];
      const clipStart = 38 + (index / clipCount) * 54;
      const renderSpan = 38 / clipCount;
      for (let snippetIndex = 0; snippetIndex < plan.length; snippetIndex += 1) {
        const snippet = plan[snippetIndex];
        const analysis = analyses.find((item) => item.sourceIndex === snippet.sourceIndex);
        if (!analysis) throw new Error(`missing source for snippet ${snippet.id}`);
        emitProgress(
          onProgress,
          clipStart + (snippetIndex / Math.max(1, plan.length)) * renderSpan,
          "rendering",
          `正在渲染第 ${index + 1} 条视频的第 ${snippetIndex + 1}/${plan.length} 个片段`,
        );
        rendered.push(await renderSnippetClip(analysis.src, analysis.audio, snippet, size));
      }
      tempOutputs.push(...rendered);
      const merged = tempPath("mp4");
      const poster = tempPath("webp");
      tempOutputs.push(merged);
      tempOutputs.push(poster);
      await concatSnippetFiles(rendered, merged, targetSec);
      emitProgress(onProgress, clipStart + 42 / clipCount, "validating", `正在验证第 ${index + 1} 条成片`);
      const actualDuration = await validateRenderedClip(merged, targetSec);
      await createVideoPoster(merged, poster);
      emitProgress(onProgress, clipStart + 52 / clipCount, "uploading", `正在保存第 ${index + 1}/${clipCount} 条成片`);
      const [videoUrl, thumbnailUrl] = await Promise.all([
        uploadFile(merged, "video/mp4"),
        uploadFile(poster, "image/webp"),
      ]);
      clips.push({
        id: `local-${index + 1}`,
        status: "completed",
        durationSeconds: actualDuration,
        aspectRatio: size.label,
        title: title?.trim() ? `${title.trim()} ${index + 1}` : `本地高光混剪 ${index + 1}`,
        viralityScore: Math.max(62, 94 - index * 4),
        thumbnailUrl,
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
  emitProgress(args.onProgress, 5, "downloading", "正在获取源视频");
  const src = args.localSourcePath || await downloadToTemp(args.videoUrl, "mp4", {
    onProgress: (received, total) => emitProgress(
      args.onProgress,
      total ? 5 + Math.min(1, received / total) * 12 : 5,
      "downloading",
      downloadProgressMessage("正在获取源视频", received, total),
    ),
  });
  try {
    emitProgress(args.onProgress, 18, "analyzing", "正在分析视频画面和声音");
    const analysis = await analyzeSource(src, 0);
    emitProgress(args.onProgress, 34, "planning", "正在规划剪辑节奏");
    return await buildHighlightMontages([analysis], count, args.durationType, args.aspectRatio, args.title, false, args.onProgress, args.uploadFile);
  } finally {
    if (!args.localSourcePath) cleanup(src);
  }
}

export async function generateLocalRemixClipPack(args: GenerateLocalRemixClipPackArgs): Promise<ClipResult[]> {
  const urls = args.videoUrls.filter((url) => typeof url === "string" && url.startsWith("http"));
  const localSources = (args.localSourcePaths || []).filter((source) => typeof source === "string" && source.length > 0);
  if (urls.length < 2 && localSources.length < 2) throw new Error("多短视频混剪至少需要 2 个素材");
  const count = Math.max(1, Math.min(10, Math.round(args.clipCount || 1)));
  emitProgress(args.onProgress, 5, "downloading", "正在获取混剪素材");
  const sources = localSources.length ? localSources : await downloadRemixSources(urls, args.onProgress);
  try {
    emitProgress(args.onProgress, 18, "analyzing", "正在分析多条视频素材");
    const analyses = await Promise.all(sources.map((src, index) => analyzeSource(src, index)));
    emitProgress(args.onProgress, 34, "planning", "正在规划混剪节奏");
    return await buildHighlightMontages(analyses, count, args.durationType, args.aspectRatio, args.title, true, args.onProgress, args.uploadFile);
  } finally {
    if (!localSources.length) cleanup(...sources);
  }
}
