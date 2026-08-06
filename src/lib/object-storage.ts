// ──────────────────────────────────────────────────────────────────────────
// Object storage re-hosting (Contabo Object Storage / any S3-compatible bucket)
//
// Generated media is created on fal.ai (and HeyGen/Ark) and lives on THEIR CDNs,
// which are external and can expire. To own the assets, we copy each finished
// file into the user's own S3-compatible bucket and store THAT url instead.
//
// Design rules (this runs inside the generation-completion path, so it must be
// bulletproof):
//   • Feature-flagged + config-guarded: a no-op unless fully configured. Until
//     then every function returns its input unchanged, so merging is safe before
//     the Contabo keys exist.
//   • Never throws. Any failure (download, upload, bad config) falls back to the
//     original url — a storage hiccup must never fail a generation.
//   • Deterministic object keys (derived from the asset id), so if the client
//     poll and the background sweeper both complete the same job, they write the
//     SAME key — an idempotent overwrite, never an orphaned duplicate.
//   • Streams the file through (lib-storage), so a 100MB video isn't buffered
//     whole in the Node process.
// ──────────────────────────────────────────────────────────────────────────
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

interface StorageConfig {
  endpoint: string;
  region: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  publicBaseUrl: string; // url prefix that serves the bucket, no trailing slash
  acl?: string; // e.g. "public-read"; omit if the bucket is public via policy
  forcePathStyle: boolean; // Contabo/MinIO need true; Aliyun OSS / AWS need false (virtual-hosted)
}

function readConfig(): StorageConfig | null {
  const enabled = /^(1|true|yes)$/i.test(process.env.OBJECT_STORAGE_ENABLED ?? "");
  if (!enabled) return null;
  const endpoint = process.env.OBJECT_STORAGE_ENDPOINT?.trim();
  const accessKey = process.env.OBJECT_STORAGE_ACCESS_KEY?.trim();
  const secretKey = process.env.OBJECT_STORAGE_SECRET_KEY?.trim();
  const bucket = process.env.OBJECT_STORAGE_BUCKET?.trim();
  // Public base url defaults to path-style endpoint/bucket if not given.
  const publicBaseUrl = (
    process.env.OBJECT_STORAGE_PUBLIC_BASE_URL?.trim() ||
    (endpoint && bucket ? `${endpoint.replace(/\/+$/, "")}/${bucket}` : "")
  ).replace(/\/+$/, "");
  if (!endpoint || !accessKey || !secretKey || !bucket || !publicBaseUrl) return null;
  return {
    endpoint,
    region: process.env.OBJECT_STORAGE_REGION?.trim() || "us-east-1",
    accessKey,
    secretKey,
    bucket,
    publicBaseUrl,
    acl: process.env.OBJECT_STORAGE_ACL?.trim() || undefined,
    // Default true (Contabo/MinIO). Set OBJECT_STORAGE_FORCE_PATH_STYLE=false for
    // Aliyun OSS / AWS S3, which reject path-style and need virtual-hosted addressing.
    forcePathStyle: !/^(0|false|no)$/i.test(process.env.OBJECT_STORAGE_FORCE_PATH_STYLE ?? ""),
  };
}

export function isObjectStorageEnabled(): boolean {
  return readConfig() !== null;
}

export async function uploadGeneratedClipFile(
  assetId: string,
  localPath: string,
  mime: string,
  suffix: string,
): Promise<string> {
  const cfg = readConfig();
  if (!cfg) throw new Error("clip_public_output_storage_unavailable");
  const safeAssetId = assetId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeSuffix = suffix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
  if (!safeAssetId || !safeSuffix) throw new Error("clip_public_output_key_invalid");
  const extension = EXT_BY_CT[mime.split(";")[0].trim()] || "bin";
  const key = `generated/${safeAssetId}/clip/${safeSuffix}.${extension}`;
  await new Upload({
    client: getClient(cfg),
    params: {
      Bucket: cfg.bucket,
      Key: key,
      Body: createReadStream(localPath),
      ContentType: mime || "application/octet-stream",
      ...(cfg.acl ? { ACL: cfg.acl as never } : {}),
    },
  }).done();
  return `${cfg.publicBaseUrl}/${key}`;
}

let _client: S3Client | null = null;
let _clientKey = "";
function getClient(cfg: StorageConfig): S3Client {
  const key = `${cfg.endpoint}|${cfg.accessKey}|${cfg.region}|${cfg.forcePathStyle}`;
  if (_client && _clientKey === key) return _client;
  _client = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    credentials: { accessKeyId: cfg.accessKey, secretAccessKey: cfg.secretKey },
    forcePathStyle: cfg.forcePathStyle, // Contabo/MinIO: true; Aliyun OSS / AWS: false
  });
  _clientKey = key;
  return _client;
}

const EXT_BY_CT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
};

function guessExt(url: string, contentType: string | null): string {
  const m = url.split("?")[0].match(/\.([a-zA-Z0-9]{2,4})$/);
  if (m) return m[1].toLowerCase();
  if (contentType && EXT_BY_CT[contentType.split(";")[0].trim()]) {
    return EXT_BY_CT[contentType.split(";")[0].trim()];
  }
  return "bin";
}

// True once a url already points at our bucket — skip re-hosting it.
function alreadyHosted(url: string, cfg: StorageConfig): boolean {
  return url.startsWith(cfg.publicBaseUrl) || url.includes(`/${cfg.bucket}/`);
}

/**
 * Copy one external url into the bucket and return the public bucket url.
 * `keyHint` makes the object key deterministic (so racing callers overwrite the
 * same object instead of creating duplicates). Returns the ORIGINAL url on any
 * failure — never throws.
 */
async function rehostOne(url: string, keyHint: string, cfg: StorageConfig): Promise<string> {
  try {
    if (!url || alreadyHosted(url, cfg)) return url;
    const res = await fetch(url);
    if (!res.ok || !res.body) return url;
    const contentType = res.headers.get("content-type");
    const ext = guessExt(url, contentType);
    const key = `generated/${keyHint}.${ext}`;
    const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
    await new Upload({
      client: getClient(cfg),
      params: {
        Bucket: cfg.bucket,
        Key: key,
        Body: body,
        ContentType: contentType || "application/octet-stream",
        ...(cfg.acl ? { ACL: cfg.acl as never } : {}),
      },
    }).done();
    return `${cfg.publicBaseUrl}/${key}`;
  } catch (err) {
    console.error("[object-storage] rehost failed, keeping original url:", String(err));
    return url;
  }
}

async function rehostOneStrict(url: string, keyHint: string, cfg: StorageConfig): Promise<string> {
  if (!url) throw new Error("service_media_output_storage_failed");
  if (url === cfg.publicBaseUrl || url.startsWith(`${cfg.publicBaseUrl}/`)) return url;

  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error("output_download_failed");
    const contentType = res.headers.get("content-type");
    const ext = guessExt(url, contentType);
    const key = `generated/${keyHint}.${ext}`;
    const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
    await new Upload({
      client: getClient(cfg),
      params: {
        Bucket: cfg.bucket,
        Key: key,
        Body: body,
        ContentType: contentType || "application/octet-stream",
        ...(cfg.acl ? { ACL: cfg.acl as never } : {}),
      },
    }).done();
    return `${cfg.publicBaseUrl}/${key}`;
  } catch {
    // Public v1 media results must never expose the provider URL, including in
    // an exception that may be normalized into an API response or server log.
    throw new Error("service_media_output_storage_failed");
  }
}

/**
 * Re-host a set of urls tied to one asset id. Returns a same-length array; any
 * url that can't be moved (or if storage is off) is passed through untouched.
 * The thumbnail, if separate, is included so it gets the same treatment.
 *
 * Keys are deterministic per (assetId, index) so the client-poll/sweeper race
 * is an idempotent overwrite.
 */
export async function rehostAssetUrls(
  assetId: string,
  urls: string[],
  thumbnailUrl?: string | null,
): Promise<{ urls: string[]; thumbnailUrl: string | null }> {
  const cfg = readConfig();
  const cleanThumb = thumbnailUrl ?? urls[0] ?? null;
  if (!cfg) return { urls, thumbnailUrl: cleanThumb };

  const mapped = await Promise.all(urls.map((u, i) => rehostOne(u, `${assetId}/${i}`, cfg)));

  // Thumbnail: reuse the mapped result if it was one of the urls; otherwise
  // re-host it under its own deterministic key.
  let thumb = cleanThumb;
  if (cleanThumb) {
    const idx = urls.indexOf(cleanThumb);
    thumb = idx >= 0 ? mapped[idx] : await rehostOne(cleanThumb, `${assetId}/thumb`, cfg);
  }
  return { urls: mapped, thumbnailUrl: thumb };
}

/**
 * Provider-neutral output hosting for the public v1 media API. Unlike the
 * compatibility helper above, this fails closed when storage is unavailable
 * or any output cannot be copied into AIVO-controlled object storage.
 */
export async function rehostAssetUrlsStrict(
  assetId: string,
  urls: string[],
): Promise<{ urls: string[] }> {
  const cfg = readConfig();
  if (!cfg) throw new Error("service_media_output_storage_unavailable");
  const mapped = await Promise.all(
    urls.map((url, index) => rehostOneStrict(url, `${assetId}/${index}`, cfg)),
  );
  return { urls: mapped };
}
