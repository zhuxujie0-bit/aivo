import { extname } from "node:path";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { ClipUploadPart } from "@/lib/clip-large-upload-contract";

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

interface ClipStorageConfig {
  endpoint: string;
  region: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  forcePathStyle: boolean;
}

export class ClipPrivateStorageConfigurationError extends Error {
  constructor() {
    super("clip_private_storage_unavailable");
    this.name = "ClipPrivateStorageConfigurationError";
  }
}

function enabled(value: string | undefined): boolean {
  return /^(1|true|yes)$/i.test(value ?? "");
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

function getClient(config: ClipStorageConfig): S3Client {
  const nextKey = [
    config.endpoint,
    config.region,
    config.accessKey,
    config.bucket,
    config.forcePathStyle,
  ].join("|");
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

export async function completePrivateMultipartUpload(input: {
  objectKey: string;
  multipartUploadId: string;
  parts: ClipUploadPart[];
}): Promise<{ bytes: number; contentType: string }> {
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
  const head = await s3.send(
    new HeadObjectCommand({
      Bucket: config.bucket,
      Key: input.objectKey,
    }),
  );
  return {
    bytes: Number(head.ContentLength ?? 0),
    contentType: String(head.ContentType ?? ""),
  };
}

export async function abortPrivateMultipartUpload(input: {
  objectKey: string;
  multipartUploadId: string;
}): Promise<void> {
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
  const config = readConfig();
  await getClient(config).send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    }),
  );
}
