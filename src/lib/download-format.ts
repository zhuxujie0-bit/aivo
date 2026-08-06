export type GeneratedImageFormat = "jpg" | "png" | "webp";
export type CanvasExportMode = "flatten" | "items";
export type CanvasExportBackground = "white" | "transparent";

export const COMPACT_IMAGE_DOWNLOAD = {
  format: "webp",
  quality: 92,
} as const;

export const LOSSLESS_PNG_COMPRESSION_LEVEL = 6;

export function canvasImageExportOptions(
  background: CanvasExportBackground,
  mode: CanvasExportMode,
): { format: GeneratedImageFormat; quality: number } {
  if (mode === "flatten" && background === "transparent") {
    return { format: "png", quality: 100 };
  }

  return COMPACT_IMAGE_DOWNLOAD;
}
