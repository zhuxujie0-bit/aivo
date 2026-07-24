export interface AlphaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  focusX?: number;
  focusY?: number;
  fadeStartRatio?: number;
}

export interface BackdropRegionScores {
  left: number;
  center: number;
  right: number;
}

export interface SpokespersonComposition {
  mode: "auto" | "manual";
  scale: number;
  x: number;
  y: number;
  flipX: boolean;
  edgeFeather: number;
}

export interface ForegroundLayout {
  width: number;
  height: number;
  x: number;
  y: number;
}

export function scoreBackdropPixels(
  pixels: Uint8Array,
  width: number,
  height: number,
): BackdropRegionScores {
  const safeWidth = Math.max(1, Math.floor(width));
  const safeHeight = Math.max(1, Math.floor(height));
  if (pixels.length < safeWidth * safeHeight) {
    throw new Error("背景分析像素数据不足");
  }

  const edgeSamples: number[] = [];
  for (let y = 0; y < safeHeight; y += 1) {
    edgeSamples.push(pixels[y * safeWidth]);
    if (safeWidth > 1) edgeSamples.push(pixels[y * safeWidth + safeWidth - 1]);
  }
  edgeSamples.sort((a, b) => a - b);
  const edgeBaseline = edgeSamples[Math.floor(edgeSamples.length / 2)] ?? 0;

  const regions: Array<keyof BackdropRegionScores> = ["left", "center", "right"];
  const scores = {} as BackdropRegionScores;
  for (let regionIndex = 0; regionIndex < regions.length; regionIndex += 1) {
    const startX = Math.floor((safeWidth * regionIndex) / 3);
    const endX = regionIndex === 2 ? safeWidth : Math.floor((safeWidth * (regionIndex + 1)) / 3);
    let difference = 0;
    let comparisons = 0;
    let total = 0;
    let totalSquared = 0;
    let pixelCount = 0;
    for (let y = 0; y < safeHeight; y += 1) {
      for (let x = startX; x < endX; x += 1) {
        const current = pixels[y * safeWidth + x];
        total += current;
        totalSquared += current * current;
        pixelCount += 1;
        if (x + 1 < endX) {
          difference += Math.abs(current - pixels[y * safeWidth + x + 1]);
          comparisons += 1;
        }
        if (y + 1 < safeHeight) {
          difference += Math.abs(current - pixels[(y + 1) * safeWidth + x]);
          comparisons += 1;
        }
      }
    }
    const mean = pixelCount ? total / pixelCount : 0;
    const variance = pixelCount
      ? Math.max(0, totalSquared / pixelCount - mean * mean)
      : 0;
    const internalEdges = comparisons ? difference / comparisons : 0;
    const backgroundContrast = Math.abs(mean - edgeBaseline);
    scores[regions[regionIndex]] =
      internalEdges + backgroundContrast * 0.35 + Math.sqrt(variance) * 0.15;
  }
  return scores;
}

type PartialComposition = Partial<SpokespersonComposition> | null | undefined;

const DEFAULT_COMPOSITION: SpokespersonComposition = {
  mode: "auto",
  scale: 0.58,
  x: 0.24,
  y: 0.58,
  flipX: false,
  edgeFeather: 0.25,
};
const AUTO_HORIZONTAL_SAFE_MARGIN = 24;
const LOWER_BODY_FADE_START = 0.92;

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function even(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

/**
 * Bria keeps a fully opaque alpha edge when the person touches the source
 * frame's bottom. Fade the lower torso gradually so that edge does not become a
 * visible rectangular video slab after placement on a new background.
 */
export function detectLowerBodyFadeStart(
  pixels: Uint8Array,
  width: number,
  height: number,
): number | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height) return null;
  const coverage: number[] = [];
  for (let y = 0; y < height; y += 1) {
    let active = 0;
    for (let x = 0; x < width; x += 1) {
      if (pixels[y * width + x] > 16) active += 1;
    }
    coverage.push(active / width);
  }

  const bottomStart = Math.max(0, Math.floor(height * 0.8));
  const bottomCoverage = coverage
    .slice(bottomStart)
    .reduce((total, value) => total + value, 0) / Math.max(1, height - bottomStart);
  if (bottomCoverage < 0.85) return null;

  const searchStart = Math.max(0, Math.floor(height * 0.45));
  const slabStart = coverage.findIndex((value, y) => y >= searchStart && value >= 0.6);
  if (slabStart < 0) return null;
  // Do not dissolve a presenter's chest or arms into the new backdrop. The
  // composition step can reposition a clip that ends at its bottom edge; here
  // we only soften the final pixels that would otherwise reveal a hard slab.
  return clamp(slabStart / height, 0.88, 0.92);
}

export function buildLowerBodyAlphaFade(fadeStartRatio = LOWER_BODY_FADE_START): string {
  const safeStart = clamp(finiteNumber(fadeStartRatio, LOWER_BODY_FADE_START), 0.6, 0.92);
  const start = safeStart.toFixed(2);
  const height = (1 - safeStart).toFixed(2);
  return `geq=lum='lum(X\\,Y)*if(lt(Y\\,H*${start})\\,1\\,(H-Y)/(H*${height}))'`;
}

/**
 * Apply a lower-body fade only when the hard source edge is visible within the
 * canvas. A presenter anchored to the canvas bottom should stay opaque because
 * its source edge is already outside the exported frame.
 */
export function shouldFadeLowerBody(
  bounds: AlphaBounds,
  composition: Pick<SpokespersonComposition, "scale" | "y">,
): boolean {
  return typeof bounds.fadeStartRatio === "number"
    && composition.scale > 0.18
    && composition.y < 0.95;
}

function anchoredOffset(
  canvasSize: number,
  layerSize: number,
  anchor: number,
  focusRatio = 0.5,
): number {
  return layerSize <= canvasSize
    ? Math.round((canvasSize - layerSize) * anchor)
    : Math.round(canvasSize * anchor - layerSize * focusRatio);
}

export function calculateAlphaFocus(
  pixels: Uint8Array,
  width: number,
  height: number,
): { x: number; y: number } | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height) return null;
  let total = 0;
  let weightedX = 0;
  let weightedY = 0;
  for (let y = 0; y < height; y += 1) {
    const verticalWeight = height > 1 ? 1 - y / (height - 1) : 1;
    for (let x = 0; x < width; x += 1) {
      const weight = (pixels[y * width + x] / 255) * verticalWeight;
      total += weight;
      weightedX += x * weight;
      weightedY += y * weight;
    }
  }
  if (total <= 0) return null;
  return { x: weightedX / total, y: weightedY / total };
}

export function calculateForegroundLayout(
  bounds: AlphaBounds,
  composition: SpokespersonComposition,
  canvasWidth = 720,
  canvasHeight = 1280,
): ForegroundLayout {
  let height = even(canvasHeight * composition.scale);
  let width = even(height * (bounds.width / Math.max(1, bounds.height)));
  if (composition.mode === "auto") {
    const safeWidth = Math.max(2, canvasWidth - AUTO_HORIZONTAL_SAFE_MARGIN * 2);
    if (width > safeWidth) {
      const shrink = safeWidth / width;
      width = even(safeWidth);
      height = even(height * shrink);
    }
  }
  const focusX = finiteNumber(bounds.focusX, bounds.x + bounds.width / 2);
  const focusY = finiteNumber(bounds.focusY, bounds.y + bounds.height / 2);
  const focusRatioX = clamp((focusX - bounds.x) / Math.max(1, bounds.width), 0, 1);
  const focusRatioY = clamp((focusY - bounds.y) / Math.max(1, bounds.height), 0, 1);
  let x = anchoredOffset(canvasWidth, width, composition.x, focusRatioX);
  if (composition.mode === "auto" && width <= canvasWidth - AUTO_HORIZONTAL_SAFE_MARGIN * 2) {
    x = Math.round(clamp(
      x,
      AUTO_HORIZONTAL_SAFE_MARGIN,
      canvasWidth - AUTO_HORIZONTAL_SAFE_MARGIN - width,
    ));
  }
  return {
    width,
    height,
    x,
    y: anchoredOffset(canvasHeight, height, composition.y, focusRatioY),
  };
}

export function mergeAlphaBounds(
  samples: Array<{ x: number; y: number; width: number; height: number }>,
  sourceWidth: number,
  sourceHeight: number,
): AlphaBounds {
  const safeWidth = Math.max(1, Math.round(finiteNumber(sourceWidth, 1)));
  const safeHeight = Math.max(1, Math.round(finiteNumber(sourceHeight, 1)));
  const valid = samples.filter((sample) =>
    [sample.x, sample.y, sample.width, sample.height].every(Number.isFinite)
    && sample.width > 0
    && sample.height > 0,
  );

  if (!valid.length) {
    return {
      x: 0,
      y: 0,
      width: safeWidth,
      height: safeHeight,
      sourceWidth: safeWidth,
      sourceHeight: safeHeight,
    };
  }

  const minX = Math.min(...valid.map((sample) => sample.x));
  const minY = Math.min(...valid.map((sample) => sample.y));
  const maxX = Math.max(...valid.map((sample) => sample.x + sample.width));
  const maxY = Math.max(...valid.map((sample) => sample.y + sample.height));
  const padX = Math.max(2, Math.round(safeWidth * 0.025));
  const padY = Math.max(2, Math.round(safeHeight * 0.025));
  const x = Math.round(clamp(minX - padX, 0, safeWidth - 1));
  const y = Math.round(clamp(minY - padY, 0, safeHeight - 1));
  const right = Math.round(clamp(maxX + padX, x + 1, safeWidth));
  const bottom = Math.round(clamp(maxY + padY, y + 1, safeHeight));

  return {
    x,
    y,
    width: right - x,
    height: bottom - y,
    sourceWidth: safeWidth,
    sourceHeight: safeHeight,
  };
}

export function parseSpokespersonComposition(
  input: unknown,
  fallback: PartialComposition = DEFAULT_COMPOSITION,
): SpokespersonComposition {
  const fallbackValue = fallback && typeof fallback === "object" ? fallback : DEFAULT_COMPOSITION;
  const value = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const mode = value.mode === "manual" || value.mode === "auto"
    ? value.mode
    : fallbackValue.mode === "manual" ? "manual" : "auto";

  return {
    mode,
    scale: clamp(finiteNumber(value.scale, finiteNumber(fallbackValue.scale, DEFAULT_COMPOSITION.scale)), 0.12, 1.05),
    x: clamp(finiteNumber(value.x, finiteNumber(fallbackValue.x, DEFAULT_COMPOSITION.x)), 0, 1),
    y: clamp(finiteNumber(value.y, finiteNumber(fallbackValue.y, DEFAULT_COMPOSITION.y)), 0, 1),
    flipX: typeof value.flipX === "boolean" ? value.flipX : fallbackValue.flipX === true,
    edgeFeather: clamp(
      finiteNumber(value.edgeFeather, finiteNumber(fallbackValue.edgeFeather, DEFAULT_COMPOSITION.edgeFeather)),
      0,
      2,
    ),
  };
}

export function chooseAutomaticComposition(
  bounds: AlphaBounds,
  scores: BackdropRegionScores = { left: 1, center: 0, right: 1 },
): SpokespersonComposition {
  const orderedRegions: Array<keyof BackdropRegionScores> = ["left", "right", "center"];
  const region = orderedRegions.reduce((best, candidate) =>
    finiteNumber(scores[candidate], Number.POSITIVE_INFINITY)
      < finiteNumber(scores[best], Number.POSITIVE_INFINITY)
      ? candidate
      : best,
  );
  const xByRegion: Record<keyof BackdropRegionScores, number> = {
    left: 0.24,
    center: 0.5,
    right: 0.76,
  };

  const subjectAspect = Math.max(0.1, bounds.width / Math.max(1, bounds.height));
  const regionWidthRatio = region === "center" ? 0.48 : 0.34;
  const widthLimitedScale = (720 * regionWidthRatio) / (1280 * subjectAspect);
  const safeCanvasScale = ((720 - AUTO_HORIZONTAL_SAFE_MARGIN * 2) / 1280) / subjectAspect;
  const motionCoverage = bounds.height / Math.max(1, bounds.sourceHeight);
  const desiredScale = motionCoverage < 0.55 ? 0.58 : 0.68;
  const isBottomTruncated = typeof bounds.fadeStartRatio === "number";
  const normalScale = Math.max(0.22, Math.min(desiredScale, widthLimitedScale, safeCanvasScale));

  return parseSpokespersonComposition({
    mode: "auto",
    // The lower edge of this source is a real camera crop, not a clean body
    // boundary. Keep it below the final canvas so it reads like a natural
    // lower-third presenter instead of a floating horizontal cutout.
    scale: isBottomTruncated ? 0.3 : normalScale,
    x: xByRegion[region],
    y: isBottomTruncated ? 1 : 0.58,
    flipX: false,
    edgeFeather: 0.25,
  });
}
