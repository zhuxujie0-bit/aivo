import { spawn } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ffmpegPath = require("ffmpeg-static");
const sharp = require("sharp");
const {
  buildLowerBodyAlphaFade,
  calculateAlphaFocus,
  chooseAutomaticComposition,
  detectLowerBodyFadeStart,
  mergeAlphaBounds,
  parseSpokespersonComposition,
  scoreBackdropPixels,
} = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));

const OUTPUT_WIDTH = 720;
const OUTPUT_HEIGHT = 1280;

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const foreground = readArg("--foreground");
const background = readArg("--background");
const outputDir = readArg("--output-dir");

if (!foreground || !background || !outputDir) {
  throw new Error("Usage: --foreground <webm> --background <image-or-video> --output-dir <dir>");
}

async function requireFile(file) {
  const info = await stat(file);
  if (!info.isFile() || info.size === 0) throw new Error(`Invalid input file: ${file}`);
}

function runFfmpeg(args, allowFailure = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (!allowFailure && code !== 0) {
        reject(new Error(`ffmpeg failed (${code}): ${stderr.slice(-1200)}`));
        return;
      }
      resolve({ code, stderr });
    });
  });
}

function parseDuration(stderr) {
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

async function probeDuration(file) {
  const result = await runFfmpeg(["-hide_banner", "-i", file], true);
  return parseDuration(result.stderr);
}

function parseDimensions(stderr) {
  const match = stderr.match(/Stream #0:\d+(?:\[[^\]]+\])?(?:\([^)]*\))?: Video:.*?(\d{2,5})x(\d{2,5})/);
  return match ? { width: Number(match[1]), height: Number(match[2]) } : { width: 720, height: 1280 };
}

async function analyzeBounds(file) {
  const result = await runFfmpeg([
    "-hide_banner", "-c:v", "libvpx-vp9", "-i", file,
    "-vf", "alphaextract,bbox=min_val=16",
    "-an", "-f", "null", "-",
  ]);
  const dimensions = parseDimensions(result.stderr);
  const samples = [...result.stderr.matchAll(/x1:(\d+)\s+x2:(\d+)\s+y1:(\d+)\s+y2:(\d+)/g)]
    .map((match) => ({
      x: Number(match[1]),
      y: Number(match[3]),
      width: Number(match[2]) - Number(match[1]) + 1,
      height: Number(match[4]) - Number(match[3]) + 1,
    }));
  const bounds = mergeAlphaBounds(samples, dimensions.width, dimensions.height);
  const alphaFrame = path.join(outputDir, "analysis-alpha.png");
  await runFfmpeg([
    "-hide_banner", "-loglevel", "error",
    "-c:v", "libvpx-vp9", "-ss", "1", "-i", file,
    "-vf", "alphaextract", "-frames:v", "1", "-update", "1",
    "-y", alphaFrame,
  ]);
  const { data, info } = await sharp(alphaFrame)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = new Uint8Array(info.width * info.height);
  for (let index = 0; index < pixels.length; index += 1) {
    pixels[index] = data[index * info.channels];
  }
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
}

async function scoreImage(file) {
  const { data, info } = await sharp(file)
    .resize(90, 160, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = new Uint8Array(info.width * info.height);
  for (let index = 0; index < pixels.length; index += 1) {
    pixels[index] = data[index * info.channels];
  }
  return scoreBackdropPixels(pixels, info.width, info.height);
}

function even(value) {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function renderedSize(bounds, composition) {
  let height = even(OUTPUT_HEIGHT * composition.scale);
  let width = even(height * (bounds.width / Math.max(1, bounds.height)));
  if (width > OUTPUT_WIDTH) {
    const ratio = OUTPUT_WIDTH / width;
    width = even(OUTPUT_WIDTH);
    height = even(height * ratio);
  }
  return { width, height };
}

function foregroundFilter(bounds, composition) {
  const size = renderedSize(bounds, composition);
  const flip = composition.flipX ? ",hflip" : "";
  const scaled = `[0:v]crop=${bounds.width}:${bounds.height}:${bounds.x}:${bounds.y}${flip},` +
    `scale=${size.width}:${size.height}:flags=lanczos,format=yuva420p`;
  const lowerBodyFade = buildLowerBodyAlphaFade(bounds.fadeStartRatio);
  const alphaFilter = composition.edgeFeather > 0
    ? `alphaextract,gblur=sigma=${composition.edgeFeather.toFixed(2)},${lowerBodyFade}`
    : `alphaextract,${lowerBodyFade}`;
  return {
    filter: `${scaled},split[fgc][fga];` +
      `[fga]${alphaFilter}[mask];` +
      `[fgc][mask]alphamerge[fg]`,
    ...size,
  };
}

function overlayFilter(backgroundFilter, bounds, composition) {
  const layer = foregroundFilter(bounds, composition);
  const x = Math.round((OUTPUT_WIDTH - layer.width) * composition.x);
  const y = Math.round((OUTPUT_HEIGHT - layer.height) * composition.y);
  return `${backgroundFilter};${layer.filter};[bg][fg]overlay=${x}:${y}:format=auto:shortest=1[v]`;
}

function outputArgs(output) {
  return [
    "-map", "[v]", "-map", "0:a?",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
    "-movflags", "+faststart", "-shortest", "-y", output,
  ];
}

async function renderWithBackground(bounds, composition, output) {
  const isImage = /\.(?:jpe?g|png|webp|avif)$/i.test(background);
  const inputArgs = isImage ? ["-loop", "1", "-i", background] : ["-stream_loop", "-1", "-i", background];
  await runFfmpeg([
    "-c:v", "libvpx-vp9", "-i", foreground,
    ...inputArgs,
    "-filter_complex", overlayFilter(
      `[1:v]scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,` +
        `crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},format=yuv420p[bg]`,
      bounds,
      composition,
    ),
    ...outputArgs(output),
  ]);
}

async function renderGreen(bounds, composition, output) {
  await runFfmpeg([
    "-c:v", "libvpx-vp9", "-i", foreground,
    "-f", "lavfi", "-i", `color=c=0x00FF00:s=${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}:r=30`,
    "-filter_complex", overlayFilter("[1:v]format=yuv420p[bg]", bounds, composition),
    ...outputArgs(output),
  ]);
}

async function extractFrame(video, output) {
  const duration = await probeDuration(video);
  const timestamp = Math.max(0, Math.min(1, (duration ?? 2) / 2));
  await runFfmpeg(["-ss", timestamp.toFixed(3), "-i", video, "-frames:v", "1", "-y", output]);
}

await requireFile(foreground);
await requireFile(background);
await mkdir(outputDir, { recursive: true });

const bounds = await analyzeBounds(foreground);
const scores = /\.(?:jpe?g|png|webp|avif)$/i.test(background)
  ? await scoreImage(background)
  : { left: 0, center: 0, right: 0 };
const automatic = chooseAutomaticComposition(bounds, scores);
const manual = parseSpokespersonComposition({
  ...automatic,
  mode: "manual",
  scale: automatic.scale * 0.88,
  x: automatic.x < 0.5 ? 0.34 : automatic.x > 0.5 ? 0.66 : 0.5,
  y: 0.62,
  flipX: !automatic.flipX,
});

const outputs = {
  green: path.join(outputDir, "green.mp4"),
  auto: path.join(outputDir, "auto.mp4"),
  manual: path.join(outputDir, "manual.mp4"),
};

await renderGreen(bounds, automatic, outputs.green);
await renderWithBackground(bounds, automatic, outputs.auto);
await renderWithBackground(bounds, manual, outputs.manual);

await Promise.all([
  extractFrame(outputs.green, path.join(outputDir, "green-frame.png")),
  extractFrame(outputs.auto, path.join(outputDir, "auto-frame.png")),
  extractFrame(outputs.manual, path.join(outputDir, "manual-frame.png")),
]);

const foregroundDuration = await probeDuration(foreground);
for (const output of Object.values(outputs)) {
  await requireFile(output);
  const duration = await probeDuration(output);
  if (foregroundDuration && (!duration || duration + 0.2 < foregroundDuration)) {
    throw new Error(`Output ended early: ${output} (${duration}s < ${foregroundDuration}s)`);
  }
}

const summary = { foreground, background, bounds, scores, automatic, manual, outputs };
await writeFile(path.join(outputDir, "summary.json"), JSON.stringify(summary, null, 2));
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
