import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { isAllowedImageHost } from "@/lib/fal-media";
import {
  cleanup,
  downloadToTemp,
  parseDurationSec,
  runFfmpeg,
  tempPath,
  uploadFileToFal,
} from "@/lib/ffmpeg-core";
import {
  chooseAutomaticComposition,
  mergeAlphaBounds,
  parseSpokespersonComposition,
  scoreBackdropPixels,
  type AlphaBounds,
  type BackdropRegionScores,
  type SpokespersonComposition,
} from "@/lib/spokesperson-composition";

const BRIA_BACKGROUND_REMOVAL_MODEL = "bria/video/background-removal/v3";
const OUTPUT_WIDTH = 720;
const OUTPUT_HEIGHT = 1280;
const BRIA_ALPHA_DECODER_ARGS = ["-c:v", "libvpx-vp9"];
const NEUTRAL_REGION_SCORES: BackdropRegionScores = { left: 0, center: 0, right: 0 };
const BOTTOM_ALPHA_FADE =
  "geq=lum='lum(X\\,Y)*if(lt(Y\\,H*0.92)\\,1\\,(H-Y)/(H*0.08))'";

fal.config({ credentials: process.env.FAL_KEY });

export type SpokespersonBackground =
  | { mode: "original" }
  | { mode: "color"; color: `#${string}` }
  | { mode: "image"; url: string }
  | { mode: "video"; url: string };

export interface BackgroundProcessingMeta {
  spokespersonBackground?: SpokespersonBackground;
  backgroundStage?: "lipsync" | "cutout" | "compositing";
  briaRequestId?: string;
  foregroundUrl?: string;
  finalUrl?: string;
  chromaKeyUrl?: string;
  alphaBounds?: AlphaBounds;
  composition?: SpokespersonComposition;
}

export interface BackgroundProcessingResult {
  status: "IN_PROGRESS" | "COMPLETED" | "FAILED";
  stage: "lipsync" | "cutout" | "compositing";
  meta: BackgroundProcessingMeta;
  videoUrl?: string;
  error?: string;
}

export interface RecompositionResult {
  videoUrl: string;
  chromaKeyUrl: string;
  alphaBounds: AlphaBounds;
  composition: SpokespersonComposition;
}

function invalidBackground(): never {
  throw new Error("背景设置无效，请重新上传素材或选择颜色");
}

export function parseSpokespersonBackground(input: unknown): SpokespersonBackground {
  if (!input || typeof input !== "object") return { mode: "original" };
  const value = input as Record<string, unknown>;
  if (value.mode === "original") return { mode: "original" };
  if (value.mode === "color") {
    if (typeof value.color !== "string" || !/^#[0-9a-f]{6}$/i.test(value.color)) {
      throw new Error("背景颜色必须是 #RRGGBB 格式");
    }
    return { mode: "color", color: value.color.toUpperCase() as `#${string}` };
  }
  if (value.mode === "image" || value.mode === "video") {
    if (typeof value.url !== "string" || !isAllowedImageHost(value.url)) {
      throw new Error(`url host not allowed: ${String(value.url || "")}`);
    }
    return { mode: value.mode, url: value.url };
  }
  return invalidBackground();
}

function parseVideoDimensions(stderr: string): { width: number; height: number } {
  const stream = stderr.match(/Stream #0:\d+(?:\[[^\]]+\])?(?:\([^)]*\))?: Video:.*?(\d{2,5})x(\d{2,5})/);
  if (!stream) return { width: OUTPUT_WIDTH, height: OUTPUT_HEIGHT };
  return { width: Number(stream[1]), height: Number(stream[2]) };
}

export async function analyzeForegroundBounds(foregroundPath: string): Promise<AlphaBounds> {
  const probe = await runFfmpeg([
    "-hide_banner",
    ...BRIA_ALPHA_DECODER_ARGS,
    "-i", foregroundPath,
    "-vf", "alphaextract,bbox=min_val=16",
    "-an", "-f", "null", "-",
  ]);
  const dimensions = parseVideoDimensions(probe.stderr);
  const samples = [...probe.stderr.matchAll(/x1:(\d+)\s+x2:(\d+)\s+y1:(\d+)\s+y2:(\d+)/g)]
    .map((match) => ({
      x: Number(match[1]),
      y: Number(match[3]),
      width: Number(match[2]) - Number(match[1]) + 1,
      height: Number(match[4]) - Number(match[3]) + 1,
    }));
  return mergeAlphaBounds(samples, dimensions.width, dimensions.height);
}

function normalizeRawPixels(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): Uint8Array {
  if (channels === 1) return new Uint8Array(data);
  const pixels = new Uint8Array(width * height);
  for (let index = 0; index < pixels.length; index += 1) {
    pixels[index] = data[index * channels];
  }
  return pixels;
}

export async function scoreImageBackdrop(backgroundPath: string): Promise<BackdropRegionScores> {
  const { data, info } = await sharp(backgroundPath)
    .resize(90, 160, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return scoreBackdropPixels(
    normalizeRawPixels(data, info.width, info.height, info.channels),
    info.width,
    info.height,
  );
}

function averageRegionScores(scores: BackdropRegionScores[]): BackdropRegionScores {
  if (!scores.length) return NEUTRAL_REGION_SCORES;
  return {
    left: scores.reduce((total, item) => total + item.left, 0) / scores.length,
    center: scores.reduce((total, item) => total + item.center, 0) / scores.length,
    right: scores.reduce((total, item) => total + item.right, 0) / scores.length,
  };
}

export async function scoreVideoBackdrop(backgroundPath: string): Promise<BackdropRegionScores> {
  const probe = await runFfmpeg(["-hide_banner", "-i", backgroundPath]);
  const duration = parseDurationSec(probe.stderr) ?? 1;
  const frames = [0.2, 0.5, 0.8].map(() => tempPath("png"));
  try {
    const scores: BackdropRegionScores[] = [];
    for (let index = 0; index < frames.length; index += 1) {
      const timestamp = Math.max(0, duration * [0.2, 0.5, 0.8][index]);
      const extracted = await runFfmpeg([
        "-hide_banner", "-loglevel", "error",
        "-ss", timestamp.toFixed(3), "-i", backgroundPath,
        "-frames:v", "1",
        "-vf", "scale=90:160:force_original_aspect_ratio=increase,crop=90:160",
        "-y", frames[index],
      ]);
      if (extracted.code === 0) scores.push(await scoreImageBackdrop(frames[index]));
    }
    return averageRegionScores(scores);
  } finally {
    cleanup(...frames);
  }
}

function even(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function renderedSize(bounds: AlphaBounds, composition: SpokespersonComposition): { width: number; height: number } {
  let height = even(OUTPUT_HEIGHT * composition.scale);
  let width = even(height * (bounds.width / Math.max(1, bounds.height)));
  if (width > OUTPUT_WIDTH) {
    const ratio = OUTPUT_WIDTH / width;
    width = even(OUTPUT_WIDTH);
    height = even(height * ratio);
  }
  return { width, height };
}

function foregroundFilter(bounds: AlphaBounds, composition: SpokespersonComposition): {
  filter: string;
  width: number;
  height: number;
} {
  const size = renderedSize(bounds, composition);
  const flip = composition.flipX ? ",hflip" : "";
  const scaled = `[0:v]crop=${bounds.width}:${bounds.height}:${bounds.x}:${bounds.y}${flip},` +
    `scale=${size.width}:${size.height}:flags=lanczos,format=yuva420p`;
  const alphaFilter = composition.edgeFeather > 0
    ? `alphaextract,gblur=sigma=${composition.edgeFeather.toFixed(2)},${BOTTOM_ALPHA_FADE}`
    : `alphaextract,${BOTTOM_ALPHA_FADE}`;
  return {
    filter: `${scaled},split[fgc][fga];` +
      `[fga]${alphaFilter}[mask];[fgc][mask]alphamerge[fg]`,
    ...size,
  };
}

function overlayFilter(
  backgroundFilter: string,
  bounds: AlphaBounds,
  composition: SpokespersonComposition,
): string {
  const foreground = foregroundFilter(bounds, composition);
  const x = Math.round((OUTPUT_WIDTH - foreground.width) * composition.x);
  const y = Math.round((OUTPUT_HEIGHT - foreground.height) * composition.y);
  return `${backgroundFilter};${foreground.filter};` +
    `[bg][fg]overlay=${x}:${y}:format=auto:shortest=1[v]`;
}

function outputArgs(output: string): string[] {
  return [
    "-map", "[v]", "-map", "0:a?",
    "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-movflags", "+faststart",
    "-shortest", "-y", output,
  ];
}

interface CompositeArgs {
  foreground: string;
  bounds: AlphaBounds;
  composition: SpokespersonComposition;
  output: string;
}

export function buildColorCompositeArgs(args: CompositeArgs & { color: string }): string[] {
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-f", "lavfi", "-i", `color=c=${args.color}:s=${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}:r=30`,
    "-filter_complex", overlayFilter("[1:v]format=yuv420p[bg]", args.bounds, args.composition),
    ...outputArgs(args.output),
  ];
}

export function buildImageCompositeArgs(args: CompositeArgs & { background: string }): string[] {
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-loop", "1", "-i", args.background,
    "-filter_complex", overlayFilter(
      `[1:v]scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,` +
        `crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},format=yuv420p[bg]`,
      args.bounds,
      args.composition,
    ),
    ...outputArgs(args.output),
  ];
}

export function buildVideoCompositeArgs(args: CompositeArgs & { background: string }): string[] {
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-stream_loop", "-1", "-i", args.background,
    "-filter_complex", overlayFilter(
      `[1:v]scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,` +
        `crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},format=yuv420p[bg]`,
      args.bounds,
      args.composition,
    ),
    ...outputArgs(args.output),
  ];
}

export function buildGreenScreenArgs(args: CompositeArgs): string[] {
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-f", "lavfi", "-i", `color=c=0x00FF00:s=${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}:r=30`,
    "-filter_complex", overlayFilter("[1:v]format=yuv420p[bg]", args.bounds, args.composition),
    ...outputArgs(args.output),
  ];
}

async function scoreBackdrop(
  background: Exclude<SpokespersonBackground, { mode: "original" }>,
  backdropPath: string | null,
): Promise<BackdropRegionScores> {
  try {
    if (background.mode === "image" && backdropPath) return await scoreImageBackdrop(backdropPath);
    if (background.mode === "video" && backdropPath) return await scoreVideoBackdrop(backdropPath);
  } catch (error) {
    console.warn("[spokesperson-background] backdrop analysis failed:", String(error));
  }
  return NEUTRAL_REGION_SCORES;
}

export async function recomposeForeground(
  foregroundUrl: string,
  background: Exclude<SpokespersonBackground, { mode: "original" }>,
  requestedComposition?: unknown,
): Promise<RecompositionResult> {
  const foreground = await downloadToTemp(foregroundUrl, "webm");
  let backdrop: string | null = null;
  const output = tempPath("mp4");
  const chromaOutput = tempPath("mp4");
  try {
    if (background.mode !== "color") {
      backdrop = await downloadToTemp(background.url, background.mode === "image" ? "image" : "mp4");
    }

    const alphaBounds = await analyzeForegroundBounds(foreground);
    const scores = await scoreBackdrop(background, backdrop);
    const composition = requestedComposition
      ? parseSpokespersonComposition(requestedComposition)
      : chooseAutomaticComposition(alphaBounds, scores);

    const common = { foreground, bounds: alphaBounds, composition, output };
    const compositeArgs = background.mode === "color"
      ? buildColorCompositeArgs({ ...common, color: background.color })
      : background.mode === "image"
        ? buildImageCompositeArgs({ ...common, background: backdrop! })
        : buildVideoCompositeArgs({ ...common, background: backdrop! });

    const composited = await runFfmpeg(compositeArgs);
    if (composited.code !== 0) {
      throw new Error(`背景合成失败: ${composited.stderr.slice(-800)}`);
    }

    const green = await runFfmpeg(buildGreenScreenArgs({
      foreground,
      bounds: alphaBounds,
      composition,
      output: chromaOutput,
    }));
    if (green.code !== 0) {
      throw new Error(`色键绿素材生成失败: ${green.stderr.slice(-800)}`);
    }

    const [videoUrl, chromaKeyUrl] = await Promise.all([
      uploadFileToFal(output, "video/mp4"),
      uploadFileToFal(chromaOutput, "video/mp4"),
    ]);
    return { videoUrl, chromaKeyUrl, alphaBounds, composition };
  } finally {
    cleanup(foreground, backdrop, output, chromaOutput);
  }
}

export async function advanceBackgroundProcessing(
  meta: BackgroundProcessingMeta,
  heygenVideoUrl: string,
): Promise<BackgroundProcessingResult> {
  const background = meta.spokespersonBackground || { mode: "original" };
  if (background.mode === "original") {
    return { status: "COMPLETED", stage: "lipsync", meta, videoUrl: heygenVideoUrl };
  }

  try {
    if (!meta.briaRequestId) {
      const submitted = await fal.queue.submit(BRIA_BACKGROUND_REMOVAL_MODEL, {
        input: {
          video_url: heygenVideoUrl,
          output_container_and_codec: "webm_vp9",
          preserve_audio: true,
          background_color: "Transparent",
        },
      });
      return {
        status: "IN_PROGRESS",
        stage: "cutout",
        meta: { ...meta, backgroundStage: "cutout", briaRequestId: submitted.request_id },
      };
    }

    const status = await fal.queue.status(BRIA_BACKGROUND_REMOVAL_MODEL, {
      requestId: meta.briaRequestId,
      logs: false,
    }) as { status: string; error?: string };
    if (status.status === "FAILED") {
      return { status: "FAILED", stage: "cutout", meta, error: status.error || "人物抠像失败" };
    }
    if (status.status !== "COMPLETED") {
      return { status: "IN_PROGRESS", stage: "cutout", meta: { ...meta, backgroundStage: "cutout" } };
    }

    const result = await fal.queue.result(BRIA_BACKGROUND_REMOVAL_MODEL, {
      requestId: meta.briaRequestId,
    }) as { data?: { video?: { url?: string } } };
    const foregroundUrl = result.data?.video?.url;
    if (!foregroundUrl) {
      return { status: "FAILED", stage: "cutout", meta, error: "人物抠像完成但未返回视频" };
    }

    const recomposed = await recomposeForeground(foregroundUrl, background);
    return {
      status: "COMPLETED",
      stage: "compositing",
      meta: {
        ...meta,
        backgroundStage: "compositing",
        foregroundUrl,
        finalUrl: recomposed.videoUrl,
        chromaKeyUrl: recomposed.chromaKeyUrl,
        alphaBounds: recomposed.alphaBounds,
        composition: recomposed.composition,
      },
      videoUrl: recomposed.videoUrl,
    };
  } catch (error) {
    return {
      status: "FAILED",
      stage: meta.briaRequestId ? "compositing" : "cutout",
      meta,
      error: error instanceof Error ? error.message : "背景处理失败",
    };
  }
}
