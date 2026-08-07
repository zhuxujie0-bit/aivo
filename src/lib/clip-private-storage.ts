import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  ClipRemoteUploadPart,
  ClipUploadPart,
} from "@/lib/clip-large-upload-contract";
import type { ClipUploadRecord } from "@/lib/clip-large-upload-contract";
import {
  abortVpsMultipartUpload,
  assertVpsClipStorageConfigured,
  completeVpsMultipartUpload,
  createVpsMultipartUpload,
  deleteVpsClipObject,
  downloadVpsClipObjectToTemp,
  headVpsClipObject,
  isVpsClipStorageMissing,
  listVpsMultipartParts,
  writeVpsMultipartPart,
} from "@/lib/clip-vps-storage";
import { cleanup, tempPath } from "@/lib/ffmpeg-core";

const PRESIGNED_PART_TTL_SECONDS = 15 * 60;
const SAFE_VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mkv",
  ".avi",
  ".mpeg",
  ".mpg",
]);

export interface ClipStorageConfig {
  endpoint: string;
  region: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  forcePathStyle: boolean;
}

export type ClipStorageDriver = "s3" | "vps";

export class ClipPrivateStorageConfigurationError extends Error {
  constructor() {
    super("clip_private_storage_unavailable");
    this.name = "ClipPrivateStorageConfigurationError";
  }
}

function enabled(value: string | undefined): boolean {
  return /^(1|true|yes)$/i.test(value ?? "");
}

export function privateClipStorageDriver(): ClipStorageDriver {
  return process.env.CLIP_UPLOAD_STORAGE_DRIVER?.trim().toLowerCase() === "vps"
    ? "vps"
    : "s3";
}

export function isVpsClipStorageDriver(): boolean {
  return privateClipStorageDriver() === "vps";
}

function readConfig(): ClipStorageConfig {
  const endpoint = process.env.CLIP_STORAGE_ENDPOINT?.trim();
  const region = process.env.CLIP_STORAGE_REGION?.trim();
  const accessKey = process.env.CLIP_STORAGE_ACCESS_KEY?.trim();
  const secretKey = process.env.CLIP_STORAGE_SECRET_KEY?.trim();
  const bucket = process.env.CLIP_STORAGE_BUCKET?.trim();
  const forcePathStyle = process.env.CLIP_STORAGE_FORCE_PATH_STYLE?.trim();
  if (
    !enabled(process.env.CLIP_STORAGE_ENABLED) ||
    !endpoint ||
    !region ||
    !accessKey ||
    !secretKey ||
    !bucket ||
    !forcePathStyle
  ) {
    throw new ClipPrivateStorageConfigurationError();
  }
  return {
    endpoint,
    region,
    accessKey,
    secretKey,
    bucket,
    forcePathStyle: enabled(forcePathStyle),
  };
}

let client: S3Client | null = null;
let clientKey = "";

export function privateClipStorageClientCacheIdentity(
  config: ClipStorageConfig,
): string {
  const secretDiscriminator = createHash("sha256")
    .update(config.secretKey)
    .digest("hex");
  return [
    config.endpoint,
    config.region,
    config.accessKey,
    secretDiscriminator,
    config.bucket,
    config.forcePathStyle,
  ].join("|");
}

function getClient(config: ClipStorageConfig): S3Client {
  const nextKey = privateClipStorageClientCacheIdentity(config);
  if (client && clientKey === nextKey) return client;
  client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: {
      accessKeyId: config.accessKey,
      secretAccessKey: config.secretKey,
    },
    forcePathStyle: config.forcePathStyle,
  });
  clientKey = nextKey;
  return client;
}

export function assertPrivateClipStorageConfigured(): void {
  if (isVpsClipStorageDriver()) {
    assertVpsClipStorageConfigured();
    return;
  }
  readConfig();
}

export function privateClipObjectKey(input: {
  userId: string;
  uploadId: string;
  fileName: string;
}): string {
  const rawExtension = extname(input.fileName).toLowerCase();
  const extension = SAFE_VIDEO_EXTENSIONS.has(rawExtension) ? rawExtension : ".bin";
  const userSegment = encodeURIComponent(input.userId).replaceAll("/", "%2F");
  return `clip-input/${userSegment}/${input.uploadId}/source${extension}`;
}

export async function createPrivateMultipartUpload(input: {
  objectKey: string;
  contentType: string;
  originalName: string;
}): Promise<{ multipartUploadId: string }> {
  if (isVpsClipStorageDriver()) {
    return createVpsMultipartUpload(input);
  }
  const config = readConfig();
  const response = await getClient(config).send(
    new CreateMultipartUploadCommand({
      Bucket: config.bucket,
      Key: input.objectKey,
      ContentType: input.contentType,
      Metadata: {
        originalname: encodeURIComponent(input.originalName).slice(0, 900),
      },
    }),
  );
  if (!response.UploadId) throw new Error("clip_multipart_upload_id_missing");
  return { multipartUploadId: response.UploadId };
}

export async function createPrivateUploadPartUrl(input: {
  objectKey: string;
  multipartUploadId: string;
  partNumber: number;
}): Promise<{ url: string; expiresAt: string }> {
  if (isVpsClipStorageDriver()) {
    throw new Error("clip_vps_part_url_not_used");
  }
  const config = readConfig();
  const url = await getSignedUrl(
    getClient(config),
    new UploadPartCommand({
      Bucket: config.bucket,
      Key: input.objectKey,
      UploadId: input.multipartUploadId,
      PartNumber: input.partNumber,
    }),
    { expiresIn: PRESIGNED_PART_TTL_SECONDS },
  );
  return {
    url,
    expiresAt: new Date(Date.now() + PRESIGNED_PART_TTL_SECONDS * 1000).toISOString(),
  };
}

export async function writePrivateMultipartPart(input: {
  objectKey: string;
  multipartUploadId: string;
  expectedBytes: number;
  partNumber: number;
  body: AsyncIterable<Uint8Array>;
}): Promise<{ bytes: number; etag: string }> {
  if (!isVpsClipStorageDriver()) {
    throw new Error("clip_private_server_part_upload_unsupported");
  }
  return writeVpsMultipartPart(input);
}

export async function listPrivateMultipartParts(input: {
  objectKey: string;
  multipartUploadId: string;
}): Promise<ClipRemoteUploadPart[]> {
  if (isVpsClipStorageDriver()) {
    return listVpsMultipartParts(input);
  }
  const config = readConfig();
  const s3 = getClient(config);
  const parts: ClipRemoteUploadPart[] = [];
  let marker: string | undefined;

  do {
    const response = await s3.send(
      new ListPartsCommand({
        Bucket: config.bucket,
        Key: input.objectKey,
        UploadId: input.multipartUploadId,
        PartNumberMarker: marker,
      }),
    );
    for (const part of response.Parts ?? []) {
      const partNumber = Number(part.PartNumber);
      const size = Number(part.Size);
      const etag = String(part.ETag ?? "");
      if (!Number.isSafeInteger(partNumber) || !Number.isSafeInteger(size) || !etag) {
        throw new Error("clip_remote_part_metadata_invalid");
      }
      parts.push({ partNumber, size, etag });
    }
    marker = response.IsTruncated
      ? String(response.NextPartNumberMarker ?? "")
      : undefined;
    if (response.IsTruncated && !marker) {
      throw new Error("clip_remote_part_pagination_invalid");
    }
  } while (marker);

  return parts.sort((left, right) => left.partNumber - right.partNumber);
}

export async function headPrivateClipObject(
  objectKey: string,
): Promise<{ bytes: number; contentType: string }> {
  if (isVpsClipStorageDriver()) {
    return headVpsClipObject({ objectKey });
  }
  const config = readConfig();
  const head = await getClient(config).send(
    new HeadObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    }),
  );
  return {
    bytes: Number(head.ContentLength ?? 0),
    contentType: String(head.ContentType ?? ""),
  };
}

export function isPrivateClipObjectMissing(error: unknown): boolean {
  if (isVpsClipStorageDriver()) return isVpsClipStorageMissing(error);
  if (!error || typeof error !== "object") return false;
  const record = error as { name?: unknown; $metadata?: { httpStatusCode?: unknown } };
  return (
    record.name === "NotFound" ||
    record.name === "NoSuchKey" ||
    record.$metadata?.httpStatusCode === 404
  );
}

export function isPrivateClipMultipartMissing(error: unknown): boolean {
  if (isVpsClipStorageDriver()) return isVpsClipStorageMissing(error);
  if (!error || typeof error !== "object") return false;
  const record = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };
  return (
    record.name === "NoSuchUpload" ||
    record.$metadata?.httpStatusCode === 404
  );
}

export async function completePrivateMultipartUpload(input: {
  objectKey: string;
  multipartUploadId: string;
  parts: ClipUploadPart[];
}): Promise<{ bytes: number; contentType: string }> {
  if (isVpsClipStorageDriver()) {
    return completeVpsMultipartUpload(input);
  }
  const config = readConfig();
  const s3 = getClient(config);
  await s3.send(
    new CompleteMultipartUploadCommand({
      Bucket: config.bucket,
      Key: input.objectKey,
      UploadId: input.multipartUploadId,
      MultipartUpload: {
        Parts: input.parts.map((part) => ({
          ETag: part.etag,
          PartNumber: part.partNumber,
        })),
      },
    }),
  );
  return headPrivateClipObject(input.objectKey);
}

export async function abortPrivateMultipartUpload(input: {
  objectKey: string;
  multipartUploadId: string;
}): Promise<void> {
  if (isVpsClipStorageDriver()) {
    await abortVpsMultipartUpload(input);
    return;
  }
  const config = readConfig();
  await getClient(config).send(
    new AbortMultipartUploadCommand({
      Bucket: config.bucket,
      Key: input.objectKey,
      UploadId: input.multipartUploadId,
    }),
  );
}

export async function deletePrivateClipObject(objectKey: string): Promise<void> {
  if (isVpsClipStorageDriver()) {
    await deleteVpsClipObject({ objectKey });
    return;
  }
  const config = readConfig();
  await getClient(config).send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    }),
  );
}

export async function downloadPrivateClipObjectToTemp(
  upload: ClipUploadRecord,
  onProgress: (event: {
    progress: number;
    phase: "downloading";
    message: string;
    receivedBytes: number;
  }) => Promise<void>,
): Promise<string> {
  if (isVpsClipStorageDriver()) {
    const rawExtension = extname(upload.objectKey).slice(1).toLowerCase();
    const extension = rawExtension && /^[a-z0-9]{2,5}$/.test(rawExtension)
      ? rawExtension
      : "mp4";
    const destination = tempPath(extension);
    let lastReportedPercent = -1;
    try {
      await downloadVpsClipObjectToTemp({
        objectKey: upload.objectKey,
        expectedBytes: upload.expectedBytes,
        destination,
        onProgress: async (receivedBytes) => {
          const percent = Math.min(
            100,
            Math.floor((receivedBytes / upload.expectedBytes) * 100),
          );
          if (percent === lastReportedPercent) return;
          lastReportedPercent = percent;
          await onProgress({
            progress: percent,
            phase: "downloading",
            message: `正在准备私有视频源 ${percent}%`,
            receivedBytes,
          });
        },
      });
      return destination;
    } catch (error) {
      cleanup(destination);
      throw error;
    }
  }
  const config = readConfig();
  const response = await getClient(config).send(
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: upload.objectKey,
    }),
  );
  if (!response.Body) throw new Error("clip_private_input_body_missing");

  const rawExtension = extname(upload.objectKey).slice(1).toLowerCase();
  const extension = rawExtension && /^[a-z0-9]{2,5}$/.test(rawExtension)
    ? rawExtension
    : "mp4";
  const destination = tempPath(extension);
  let receivedBytes = 0;
  let lastReportedPercent = -1;

  async function* countBytes(source: AsyncIterable<Uint8Array>) {
    for await (const chunk of source) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      receivedBytes += bytes.byteLength;
      if (receivedBytes > upload.expectedBytes) {
        throw new Error("clip_private_input_exceeds_expected_bytes");
      }
      const percent = Math.min(
        100,
        Math.floor((receivedBytes / upload.expectedBytes) * 100),
      );
      if (percent !== lastReportedPercent) {
        lastReportedPercent = percent;
        await onProgress({
          progress: percent,
          phase: "downloading",
          message: `正在下载私有视频源 ${percent}%`,
          receivedBytes,
        });
      }
      yield bytes;
    }
  }

  try {
    const source = Readable.from(response.Body as AsyncIterable<Uint8Array>);
    await pipeline(source, countBytes, createWriteStream(destination, { flags: "wx" }));
    if (receivedBytes !== upload.expectedBytes) {
      throw new Error("clip_private_input_size_mismatch");
    }
    return destination;
  } catch (error) {
    cleanup(destination);
    throw error;
  }
}
