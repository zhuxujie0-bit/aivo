export type GeneratedImageFormat = "jpg" | "png" | "webp";

export interface GeneratedImageDownloadOptions {
  url: string;
  filename: string;
  format?: GeneratedImageFormat;
  quality?: number;
}

export interface GeneratedVideoDownloadOptions {
  url: string;
  filename: string;
}

export class GeneratedDownloadError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "GeneratedDownloadError";
  }
}

function sanitizeFilename(filename: string, fallback: string): string {
  const cleaned = filename
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return cleaned || fallback;
}

function withExtension(filename: string, extension: string, fallback: string): string {
  const cleaned = sanitizeFilename(filename, fallback);
  const withoutMediaExtension = cleaned.replace(/\.(?:jpe?g|png|webp|mp4|mov|webm)$/i, "");
  return `${withoutMediaExtension}.${extension}`;
}

async function requestDownload(
  endpoint: string,
  payload: Record<string, unknown>,
  filename: string,
): Promise<void> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { error?: unknown };
    throw new GeneratedDownloadError(
      typeof data.error === "string" ? data.error : "下载失败，请稍后重试。",
      response.status,
    );
  }

  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function downloadGeneratedImage(
  options: GeneratedImageDownloadOptions,
): Promise<void> {
  const format = options.format ?? "png";
  const quality = Math.min(100, Math.max(1, Math.round(options.quality ?? 100)));
  await requestDownload(
    "/api/download",
    { imageUrl: options.url, format, quality },
    withExtension(options.filename, format, `aivo-image.${format}`),
  );
}

/** Request the existing 4× AuraSR pipeline and return its trusted media URL. */
export async function requestHighDefinitionImageUrl(imageUrl: string): Promise<string> {
  const response = await fetch("/api/ai-tool/upscale", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl }),
  });
  const data = await response.json().catch(() => ({})) as { url?: unknown; error?: unknown };

  if (!response.ok || typeof data.url !== "string" || !data.url) {
    throw new GeneratedDownloadError(
      typeof data.error === "string" ? data.error : "高清处理失败，请稍后重试。",
      response.status,
    );
  }

  return data.url;
}

/**
 * Produce a true high-definition download instead of merely re-encoding the
 * generation result. The existing server endpoint owns authorization, credit
 * charging, and the 4× AuraSR call; this helper only coordinates that result
 * with the normal trusted download route.
 */
export async function downloadHighDefinitionImage(
  options: GeneratedImageDownloadOptions,
): Promise<void> {
  const highDefinitionUrl = await requestHighDefinitionImageUrl(options.url);

  await downloadGeneratedImage({
    ...options,
    url: highDefinitionUrl,
    format: "webp",
    quality: 92,
  });
}

export async function downloadGeneratedVideo(
  options: GeneratedVideoDownloadOptions,
): Promise<void> {
  await requestDownload(
    "/api/download-video",
    { videoUrl: options.url },
    withExtension(options.filename, "mp4", "aivo-video.mp4"),
  );
}
