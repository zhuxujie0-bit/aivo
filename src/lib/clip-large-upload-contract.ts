export const CLIP_MAX_UPLOAD_BYTES = 10 * 1024 ** 3;
export const CLIP_MULTIPART_PART_BYTES = 64 * 1024 ** 2;
export const CLIP_MAX_SOURCE_COUNT = 10;

export type ClipUploadState =
  | "uploading"
  | "importing"
  | "completing"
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

export interface ClipRemoteUploadPart extends ClipUploadPart {
  size: number;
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
    public readonly status: 400 | 409 | 413 = 400,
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

function canonicalEtag(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1)
    : trimmed;
}

export function assertClipMultipartLayout(
  expectedBytes: number,
  submittedParts: ClipUploadPart[],
  remoteParts: ClipRemoteUploadPart[],
): void {
  const expectedCount = multipartPartCount(expectedBytes);
  if (
    submittedParts.length !== expectedCount ||
    remoteParts.length !== expectedCount
  ) {
    throw new ClipUploadValidationError("远端分片数量与视频大小不匹配", 409);
  }

  for (let index = 0; index < expectedCount; index += 1) {
    const expectedPartNumber = index + 1;
    const submitted = submittedParts[index];
    const remote = remoteParts[index];
    const expectedPartSize =
      index === expectedCount - 1
        ? expectedBytes - CLIP_MULTIPART_PART_BYTES * index
        : CLIP_MULTIPART_PART_BYTES;

    if (
      submitted?.partNumber !== expectedPartNumber ||
      remote?.partNumber !== expectedPartNumber
    ) {
      throw new ClipUploadValidationError("远端分片编号必须连续且完整", 409);
    }
    if (
      !submitted.etag ||
      !remote.etag ||
      canonicalEtag(submitted.etag) !== canonicalEtag(remote.etag)
    ) {
      throw new ClipUploadValidationError("远端分片 ETag 与提交记录不一致", 409);
    }
    if (!Number.isSafeInteger(remote.size) || remote.size !== expectedPartSize) {
      throw new ClipUploadValidationError(
        index === expectedCount - 1
          ? "最后一个远端分片大小与视频余量不匹配"
          : "非末尾远端分片必须是 64 MiB",
        409,
      );
    }
  }
}

export type ClipUploadOperation = "part-url" | "complete" | "abort";
export type ClipUploadLifecycleAction =
  | "allow"
  | "claim"
  | "reconcile"
  | "already-ready"
  | "already-cancelled"
  | "cleanup"
  | "expired"
  | "missing"
  | "reject";

export function clipUploadLifecycleAction(
  upload: Pick<ClipUploadRecord, "state" | "expiresAt">,
  operation: ClipUploadOperation,
  now = Date.now(),
): ClipUploadLifecycleAction {
  const expiresAt = Date.parse(upload.expiresAt);
  const activeBeforeCompletion =
    upload.state === "uploading" || upload.state === "importing";
  const expirable =
    activeBeforeCompletion || upload.state === "completing";
  if (
    expirable &&
    (!Number.isFinite(expiresAt) || expiresAt <= now)
  ) {
    return "expired";
  }
  if (upload.state === "expired") return "expired";
  if (upload.state === "ready") return "already-ready";
  if (upload.state === "cancelled") return "already-cancelled";

  if (operation === "part-url") {
    return upload.state === "uploading" ? "allow" : "reject";
  }
  if (operation === "complete") {
    if (upload.state === "uploading") return "claim";
    if (upload.state === "completing") return "reconcile";
    return "reject";
  }
  return activeBeforeCompletion ? "claim" : "reject";
}

export function decideClipUploadLifecycle(
  upload: Pick<ClipUploadRecord, "userId" | "state" | "expiresAt">,
  actorUserId: string,
  operation: ClipUploadOperation,
  now = Date.now(),
): ClipUploadLifecycleAction {
  if (upload.userId !== actorUserId) return "missing";
  if (
    operation === "abort" &&
    (upload.state === "expired" || upload.state === "failed")
  ) {
    return "cleanup";
  }
  return clipUploadLifecycleAction(upload, operation, now);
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
