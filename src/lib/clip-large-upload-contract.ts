export const CLIP_MAX_UPLOAD_BYTES = 10 * 1024 ** 3;
export const CLIP_MULTIPART_PART_BYTES = 64 * 1024 ** 2;
export const CLIP_MAX_SOURCE_COUNT = 10;

export type ClipUploadState =
  | "uploading"
  | "importing"
  | "ready"
  | "failed"
  | "cancelled"
  | "expired";

export type ClipJobState = "queued" | "running" | "completed" | "failed" | "cancelled";
export type ClipSourceMode = "single" | "multi";

export interface ClipUploadPart {
  partNumber: number;
  etag: string;
}

export interface ClipUploadRecord {
  id: string;
  userId: string;
  state: ClipUploadState;
  objectKey: string;
  multipartUploadId: string | null;
  originalName: string;
  contentType: string;
  expectedBytes: number;
  receivedBytes: number;
  fingerprint: string | null;
  sourceUrl: string | null;
  completedParts: ClipUploadPart[];
  progress: number;
  phase: string;
  message: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface ClipLargeJobRecord {
  id: string;
  assetId: string;
  userId: string;
  state: ClipJobState;
  mode: ClipSourceMode;
  uploadIds: string[];
  requestedClipCount: number;
  durationType: string;
  aspectRatio: string;
  title: string | null;
  prompt: string | null;
  captions: boolean | null;
  progress: number;
  phase: string;
  message: string;
  result: unknown[];
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export class ClipUploadValidationError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 413 = 400,
  ) {
    super(message);
    this.name = "ClipUploadValidationError";
  }
}

export function assertClipSourceSize(bytes: number): void {
  if (!Number.isFinite(bytes) || !Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new ClipUploadValidationError("视频文件大小必须是正整数");
  }
  if (bytes > CLIP_MAX_UPLOAD_BYTES) {
    throw new ClipUploadValidationError("AI 视频剪辑单次最多支持 10 GiB", 413);
  }
}

export function assertClipVideoMime(contentType: string): void {
  if (
    typeof contentType !== "string" ||
    !/^video\/[a-z0-9][a-z0-9.+-]*$/i.test(contentType.trim())
  ) {
    throw new ClipUploadValidationError("仅支持有效的视频文件类型");
  }
}

export function multipartPartCount(bytes: number): number {
  assertClipSourceSize(bytes);
  return Math.ceil(bytes / CLIP_MULTIPART_PART_BYTES);
}

export function maxPartNumber(bytes: number): number {
  return multipartPartCount(bytes);
}

export function assertClipPartNumber(partNumber: number, expectedBytes: number): void {
  const maximum = maxPartNumber(expectedBytes);
  if (
    !Number.isSafeInteger(partNumber) ||
    partNumber < 1 ||
    partNumber > maximum
  ) {
    throw new ClipUploadValidationError(`分片编号必须在 1 到 ${maximum} 之间`, 413);
  }
}

export function assertClipSourceSet(
  sources: Array<{ id: string; bytes: number }>,
  mode: ClipSourceMode,
): void {
  if (!Array.isArray(sources)) {
    throw new ClipUploadValidationError("视频来源格式无效");
  }
  if (sources.length > CLIP_MAX_SOURCE_COUNT) {
    throw new ClipUploadValidationError(`一次最多处理 ${CLIP_MAX_SOURCE_COUNT} 个视频来源`, 413);
  }
  if (mode === "single" && sources.length !== 1) {
    throw new ClipUploadValidationError("单视频剪辑只能包含 1 个视频来源");
  }
  if (mode === "multi" && sources.length < 2) {
    throw new ClipUploadValidationError("混剪至少 2 个视频来源");
  }
  if (mode !== "single" && mode !== "multi") {
    throw new ClipUploadValidationError("剪辑模式无效");
  }

  let totalBytes = 0;
  for (const source of sources) {
    if (!source?.id || typeof source.id !== "string") {
      throw new ClipUploadValidationError("视频来源 ID 无效");
    }
    assertClipSourceSize(source.bytes);
    totalBytes += source.bytes;
  }
  if (!Number.isSafeInteger(totalBytes) || totalBytes > CLIP_MAX_UPLOAD_BYTES) {
    throw new ClipUploadValidationError("混剪视频合计不能超过 10 GiB", 413);
  }
}
