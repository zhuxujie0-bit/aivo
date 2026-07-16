import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveInput } from "@/lib/media-proxy";
import {
  isAllowedConfiguredMediaUrl,
  isAllowedImageHost,
  isAllowedMediaHost,
} from "@/lib/url-allowlist";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";

export type DownloadMediaKind = "image" | "video";

export interface DownloadSource {
  buffer: Buffer;
  contentType: string;
}

export class DownloadSourceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DownloadSourceError";
  }
}

const PROXIED_MEDIA_PREFIX = "/api/m/";
const LOCAL_GENERATED_PREFIX = "/generated-local/";
const LOCAL_GENERATED_DIR = path.join(process.cwd(), "public", "generated-local");
const MAX_REDIRECTS = 3;

function invalidSource(): DownloadSourceError {
  return new DownloadSourceError(400, "E_MEDIA_URL", "生成结果地址已失效，请从我的资产重试。");
}

function contentTypeForLocalFile(fileName: string, kind: DownloadMediaKind): string {
  const ext = path.extname(fileName).toLowerCase();
  const known: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
  };
  return known[ext] ?? (kind === "video" ? "video/mp4" : "application/octet-stream");
}

async function readLocalGenerated(rawUrl: string, kind: DownloadMediaKind): Promise<DownloadSource> {
  const cleanPath = rawUrl.split(/[?#]/, 1)[0];
  const encodedName = cleanPath.slice(LOCAL_GENERATED_PREFIX.length);
  let fileName: string;
  try {
    fileName = decodeURIComponent(encodedName);
  } catch {
    throw invalidSource();
  }
  if (!fileName || fileName === "." || fileName === ".." || fileName.includes("/") || fileName.includes("\\") || path.basename(fileName) !== fileName) {
    throw invalidSource();
  }

  const filePath = path.resolve(LOCAL_GENERATED_DIR, fileName);
  if (!filePath.startsWith(`${path.resolve(LOCAL_GENERATED_DIR)}${path.sep}`)) throw invalidSource();

  try {
    return {
      buffer: await fs.readFile(filePath),
      contentType: contentTypeForLocalFile(fileName, kind),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new DownloadSourceError(404, "E_MEDIA_MISSING", "生成文件已失效，请重新生成。");
    }
    throw error;
  }
}

function assertAllowedRemoteSource(url: string, kind: DownloadMediaKind): void {
  const providerAllowed = kind === "image" ? isAllowedImageHost(url) : isAllowedMediaHost(url);
  if (!isSafePublicHttpsUrl(url) || (!providerAllowed && !isAllowedConfiguredMediaUrl(url))) {
    throw invalidSource();
  }
}

async function fetchRemoteMedia(url: string, kind: DownloadMediaKind): Promise<DownloadSource> {
  let currentUrl = url;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    assertAllowedRemoteSource(currentUrl, kind);
    let response: Response;
    try {
      response = await fetch(currentUrl, { redirect: "manual" });
    } catch {
      throw new DownloadSourceError(502, "E_MEDIA_FETCH", "文件暂时无法获取，请稍后重试。");
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirectCount === MAX_REDIRECTS) throw invalidSource();
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        throw invalidSource();
      }
      continue;
    }

    if (!response.ok) throw new DownloadSourceError(502, "E_MEDIA_FETCH", "文件暂时无法获取，请稍后重试。");
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get("content-type") || "application/octet-stream",
    };
  }
  throw invalidSource();
}

export async function readDownloadSource(rawUrl: string, kind: DownloadMediaKind): Promise<DownloadSource> {
  const source = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!source) throw invalidSource();

  if (source.startsWith(LOCAL_GENERATED_PREFIX)) return readLocalGenerated(source, kind);

  if (source.includes(PROXIED_MEDIA_PREFIX)) {
    const resolved = resolveInput(source);
    if (resolved === source) throw invalidSource();
    assertAllowedRemoteSource(resolved, kind);
    return fetchRemoteMedia(resolved, kind);
  }

  assertAllowedRemoteSource(source, kind);
  return fetchRemoteMedia(source, kind);
}
