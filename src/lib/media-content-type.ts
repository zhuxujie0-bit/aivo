const SUPPORTED_VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

export function normalizeVideoContentType(contentType: string): string {
  const normalized = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return SUPPORTED_VIDEO_TYPES.has(normalized) ? normalized : "video/mp4";
}
