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
  calculateAlphaFocus,
  calculateForegroundLayout,
  buildLowerBodyAlphaFade,
  chooseAutomaticComposition,
  detectLowerBodyFadeStart,
  mergeAlphaBounds,
  parseSpokespersonComposition,
  scoreBackdropPixels,
  shouldFadeLowerBody,
  type AlphaBounds,
  type BackdropRegionScores,
  type SpokespersonComposition,
} from "@/lib/spokesperson-composition";

const BRIA_BACKGROUND_REMOVAL_MODEL = "bria/video/background-removal/v3";
const OUTPUT_WIDTH = 720;
const OUTPUT_HEIGHT = 1280;
const BRIA_ALPHA_DECODER_ARGS = ["-c:v", "libvpx-vp9"];
// Bria can leave a faint low-alpha remnant around a truncated source frame.
// Remove that leak before blurring the real subject edge.
const ALPHA_BLEED_CUTOFF = 48;
const NEUTRAL_REGION_SCORES: BackdropRegionScores = { left: 0, center: 0, right: 0 };

fal.config({ credentials: process.env.FAL_KEY });

export type SpokespersonBackground =
  | { mode: "original" }
  | { mode: "color"; color: `#${string}` }
  | { mode: "image"; url: string }
  | { mode: "video"; url: string };

export interface BackgroundProcessingMeta {
  spokespersonBackground?: SpokespersonBackground;
  // Preserve the completed HeyGen source so retries resume background work
  // instead of submitting another paid lip-sync request.
  lipsyncVideoUrl?: string;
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

function parseVideoFrame(stderr: string): { width: number; height: number } | null {
  const stream = stderr.match(/Stream #0:\d+(?:\[[^\]]+\])?(?:\([^)]*\))?: Video:.*?(\d{2,5})x(\d{2,5})/);
  if (!stream) return null;
  return { width: Number(stream[1]), height: Number(stream[2]) };
}

function parseVideoDimensions(stderr: string): { width: number; height: number } {
  return parseVideoFrame(stderr) ?? { width: OUTPUT_WIDTH, height: OUTPUT_HEIGHT };
}

async function probeVideoFrame(videoPath: string): Promise<{ width: number; height: number } | null> {
  const probe = await runFfmpeg(["-hide_banner", "-i", videoPath]);
  return parseVideoFrame(probe.stderr);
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
  const bounds = mergeAlphaBounds(samples, dimensions.width, dimensions.height);
  const alphaFrame = tempPath("png");
  try {
    const duration = parseDurationSec(probe.stderr) ?? 1;
    const extracted = await runFfmpeg([
      "-hide_banner", "-loglevel", "error",
      ...BRIA_ALPHA_DECODER_ARGS,
      "-ss", Math.max(0, duration * 0.5).toFixed(3),
      "-i", foregroundPath,
      "-vf", "alphaextract",
      "-frames:v", "1",
      "-update", "1",
      "-y", alphaFrame,
    ]);
    if (extracted.code !== 0) return bounds;
    const { data, info } = await sharp(alphaFrame)
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixels = normalizeRawPixels(data, info.width, info.height, info.channels);
    const focus = calculateAlphaFocus(pixels, info.width, info.height);
    const fadeStartRatio = detectLowerBodyFadeStart(pixels, info.width, info.height);
    return {
      ...bounds,
      ...(focus ? {
        focusX: focus.x * (dimensions.width / info.width),
        focusY: focus.y * (dimensions.height / info.height),
      } : {}),
      ...(fadeStartRatio === null ? {} : { fadeStartRatio }),
    };
  } finally {
    cleanup(alphaFrame);
  }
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

function foregroundFilter(bounds: AlphaBounds, composition: SpokespersonComposition): {
  filter: string;
  width: number;
  height: number;
} {
  const size = calculateForegroundLayout(bounds, composition, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  const flip = composition.flipX ? ",hflip" : "";
  const scaled = `[0:v]crop=${bounds.width}:${bounds.height}:${bounds.x}:${bounds.y}${flip},` +
    `scale=${size.width}:${size.height}:flags=lanczos,format=yuva420p`;
  const lowerBodyFade = shouldFadeLowerBody(bounds, composition)
    ? `,${buildLowerBodyAlphaFade(bounds.fadeStartRatio)}`
    : "";
  const alphaBleedCleanup = `lut=y='if(lt(val,${ALPHA_BLEED_CUTOFF}),0,val)'`;
  const alphaFilter = composition.edgeFeather > 0
    ? `alphaextract,${alphaBleedCleanup},gblur=sigma=${composition.edgeFeather.toFixed(2)}${lowerBodyFade}`
    : `alphaextract,${alphaBleedCleanup}${lowerBodyFade}`;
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
  const layout = calculateForegroundLayout(bounds, composition, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  const foreground = foregroundFilter(bounds, composition);
  return `${backgroundFilter};${foreground.filter};` +
    `[bg][fg]overlay=${layout.x}:${layout.y}:format=auto:shortest=1[v]`;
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

interface PreserveFrameCompositeArgs {
  foreground: string;
  frame: { width: number; height: number };
  output: string;
}

/**
 * The default replacement keeps the original video canvas and alpha layer intact.
 * Background media is the only input that is scaled or cropped to the source frame.
 */
function preserveFrameOverlayFilter(
  backgroundFilter: string,
  frame: { width: number; height: number },
): string {
  const { width, height } = frame;
  return `${backgroundFilter};[0:v]scale=${width}:${height}:flags=lanczos,format=yuva420p[fg];` +
    `[bg][fg]overlay=0:0:format=auto:shortest=1[v]`;
}

export function buildPreserveFrameColorCompositeArgs(
  args: PreserveFrameCompositeArgs & { color: string },
): string[] {
  const { width, height } = args.frame;
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-f", "lavfi", "-i", `color=c=${args.color}:s=${width}x${height}:r=30`,
    "-filter_complex", preserveFrameOverlayFilter("[1:v]format=yuv420p[bg]", args.frame),
    ...outputArgs(args.output),
  ];
}

export function buildPreserveFrameImageCompositeArgs(
  args: PreserveFrameCompositeArgs & { background: string },
): string[] {
  const { width, height } = args.frame;
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-loop", "1", "-i", args.background,
    "-filter_complex", preserveFrameOverlayFilter(
      `[1:v]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height},format=yuv420p[bg]`,
      args.frame,
    ),
    ...outputArgs(args.output),
  ];
}

export function buildPreserveFrameVideoCompositeArgs(
  args: PreserveFrameCompositeArgs & { background: string },
): string[] {
  const { width, height } = args.frame;
  return [
    ...BRIA_ALPHA_DECODER_ARGS, "-i", args.foreground,
    "-stream_loop", "-1", "-i", args.background,
    "-filter_complex", preserveFrameOverlayFilter(
      `[1:v]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height},format=yuv420p[bg]`,
      args.frame,
    ),
    ...outputArgs(args.output),
  ];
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
  sourceVideoUrl?: string,
): Promise<RecompositionResult> {
  const foreground = await downloadToTemp(foregroundUrl, "webm");
  let backdrop: string | null = null;
  let sourceVideo: string | null = null;
  const output = tempPath("mp4");
  const chromaOutput = tempPath("mp4");
  try {
    if (background.mode !== "color") {
      backdrop = await downloadToTemp(background.url, background.mode === "image" ? "image" : "mp4");
    }

    const alphaBounds = await analyzeForegroundBounds(foreground);
    const preserveSourceFrame = requestedComposition == null;
    let sourceFrame: { width: number; height: number } | null = null;
    if (preserveSourceFrame && sourceVideoUrl) {
      try {
        sourceVideo = await downloadToTemp(sourceVideoUrl, "mp4");
        sourceFrame = await probeVideoFrame(sourceVideo);
      } catch (error) {
        console.warn("[spokesperson-background] source frame probe failed:", String(error));
      }
    }
    const frame = sourceFrame ?? { width: alphaBounds.sourceWidth, height: alphaBounds.sourceHeight };
    const scores = preserveSourceFrame ? NEUTRAL_REGION_SCORES : await scoreBackdrop(background, backdrop);
    const composition = requestedComposition
      ? parseSpokespersonComposition(requestedComposition)
      : chooseAutomaticComposition(alphaBounds, scores);

    const common = { foreground, bounds: alphaBounds, composition, output };
    const compositeArgs = preserveSourceFrame
      ? background.mode === "color"
        ? buildPreserveFrameColorCompositeArgs({ foreground, frame, output, color: background.color })
        : background.mode === "image"
          ? buildPreserveFrameImageCompositeArgs({ foreground, frame, output, background: backdrop! })
          : buildPreserveFrameVideoCompositeArgs({ foreground, frame, output, background: backdrop! })
      : background.mode === "color"
        ? buildColorCompositeArgs({ ...common, color: background.color })
        : background.mode === "image"
          ? buildImageCompositeArgs({ ...common, background: backdrop! })
          : buildVideoCompositeArgs({ ...common, background: backdrop! });

    const composited = await runFfmpeg(compositeArgs);
    if (composited.code !== 0) {
      throw new Error(`背景合成失败: ${composited.stderr.slice(-800)}`);
    }

    const green = await runFfmpeg(preserveSourceFrame
      ? buildPreserveFrameColorCompositeArgs({
        foreground,
        frame,
        color: "0x00FF00",
        output: chromaOutput,
      })
      : buildGreenScreenArgs({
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
    cleanup(foreground, backdrop, sourceVideo, output, chromaOutput);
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

    const recomposed = await recomposeForeground(foregroundUrl, background, undefined, heygenVideoUrl);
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
