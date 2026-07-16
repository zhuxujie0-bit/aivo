export interface AlphaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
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

  const regions: Array<keyof BackdropRegionScores> = ["left", "center", "right"];
  const scores = {} as BackdropRegionScores;
  for (let regionIndex = 0; regionIndex < regions.length; regionIndex += 1) {
    const startX = Math.floor((safeWidth * regionIndex) / 3);
    const endX = regionIndex === 2 ? safeWidth : Math.floor((safeWidth * (regionIndex + 1)) / 3);
    let difference = 0;
    let comparisons = 0;
    for (let y = 0; y < safeHeight; y += 1) {
      for (let x = startX; x < endX; x += 1) {
        const current = pixels[y * safeWidth + x];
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
    scores[regions[regionIndex]] = comparisons ? difference / comparisons : 0;
  }
  return scores;
}

type PartialComposition = Partial<SpokespersonComposition> | null | undefined;

const DEFAULT_COMPOSITION: SpokespersonComposition = {
  mode: "auto",
  scale: 0.72,
  x: 0.5,
  y: 0.56,
  flipX: false,
  edgeFeather: 0.7,
};

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
    scale: clamp(finiteNumber(value.scale, finiteNumber(fallbackValue.scale, DEFAULT_COMPOSITION.scale)), 0.45, 1.05),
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
  const orderedRegions: Array<keyof BackdropRegionScores> = ["center", "left", "right"];
  const region = orderedRegions.reduce((best, candidate) =>
    finiteNumber(scores[candidate], Number.POSITIVE_INFINITY)
      < finiteNumber(scores[best], Number.POSITIVE_INFINITY)
      ? candidate
      : best,
  );
  const xByRegion: Record<keyof BackdropRegionScores, number> = {
    left: 0.22,
    center: 0.5,
    right: 0.78,
  };

  const subjectAspect = Math.max(0.1, bounds.width / Math.max(1, bounds.height));
  const regionWidthRatio = region === "center" ? 0.56 : 0.44;
  const widthLimitedScale = (720 * regionWidthRatio) / (1280 * subjectAspect);
  const motionCoverage = bounds.height / Math.max(1, bounds.sourceHeight);
  const desiredScale = motionCoverage < 0.55 ? 0.7 : 0.82;

  return parseSpokespersonComposition({
    mode: "auto",
    scale: Math.min(desiredScale, widthLimitedScale),
    x: xByRegion[region],
    y: 0.56,
    flipX: false,
    edgeFeather: 0.7,
  });
}
