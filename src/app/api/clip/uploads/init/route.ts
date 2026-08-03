import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  CLIP_MAX_UPLOAD_BYTES,
  CLIP_MULTIPART_PART_BYTES,
  ClipUploadValidationError,
  assertClipSourceSize,
  assertClipVideoMime,
} from "@/lib/clip-large-upload-contract";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import {
  attachMultipartUploadIdForUser,
  createClipUpload,
  failClipUploadForUser,
  getClipUploadForUser,
} from "@/lib/clip-large-upload-store";
import {
  ClipPrivateStorageConfigurationError,
  abortPrivateMultipartUpload,
  assertPrivateClipStorageConfigured,
  createPrivateMultipartUpload,
  privateClipObjectKey,
} from "@/lib/clip-private-storage";
import { getPool } from "@/lib/pg";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const runtime = "nodejs";
export const maxDuration = 30;

interface InitBody {
  fileName?: unknown;
  size?: unknown;
  contentType?: unknown;
  fingerprint?: unknown;
}

function serviceUnavailable(): NextResponse {
  return NextResponse.json(
    { error: "大文件上传服务暂不可用，请稍后重试" },
    { status: 503 },
  );
}

function initErrorResponse(error: unknown): NextResponse {
  if (error instanceof ClipUploadValidationError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ClipPrivateStorageConfigurationError) return serviceUnavailable();
  console.error(
    "[clip-uploads/init] failed:",
    error instanceof Error ? error.name : "unknown_error",
  );
  return serviceUnavailable();
}

function uploadResponse(upload: {
  id: string;
  state: string;
  expectedBytes: number;
  receivedBytes: number;
  progress: number;
  phase: string;
  message: string;
  error: string | null;
}) {
  return {
    id: upload.id,
    state: upload.state,
    expectedBytes: upload.expectedBytes,
    receivedBytes: upload.receivedBytes,
    progress: upload.progress,
    phase: upload.phase,
    message: upload.message,
    error: upload.error,
  };
}

export async function POST(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  if (!getPool()) return serviceUnavailable();

  let body: InitBody;
  try {
    body = (await req.json()) as InitBody;
  } catch {
    return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
  }

  let createdHere = false;
  let createdMultipart:
    | { objectKey: string; multipartUploadId: string }
    | undefined;
  let uploadId = "";
  try {
    const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
    const contentType =
      typeof body.contentType === "string" ? body.contentType.trim().toLowerCase() : "";
    const size = Number(body.size);
    const fingerprint =
      typeof body.fingerprint === "string" ? body.fingerprint.trim() : "";
    if (!fileName || fileName.length > 500) {
      throw new ClipUploadValidationError("视频文件名无效");
    }
    if (!fingerprint || fingerprint.length > 500) {
      throw new ClipUploadValidationError("视频指纹无效");
    }
    assertClipSourceSize(size);
    assertClipVideoMime(contentType);
    assertPrivateClipStorageConfigured();
    await ensureClipLargeUploadSchema();

    uploadId = randomUUID();
    const objectKey = privateClipObjectKey({
      userId: session.userId,
      uploadId,
      fileName,
    });
    let upload = await createClipUpload({
      id: uploadId,
      userId: session.userId,
      originalName: fileName,
      contentType,
      expectedBytes: size,
      fingerprint,
      objectKey,
      state: "uploading",
    });
    createdHere = upload.id === uploadId;
    if (upload.expectedBytes !== size || upload.contentType !== contentType) {
      return NextResponse.json(
        { error: "该视频指纹已用于不同文件，请重新选择视频" },
        { status: 409 },
      );
    }

    if (!upload.multipartUploadId) {
      const multipart = await createPrivateMultipartUpload({
        objectKey: upload.objectKey,
        contentType: upload.contentType,
        originalName: upload.originalName,
      });
      createdMultipart = {
        objectKey: upload.objectKey,
        multipartUploadId: multipart.multipartUploadId,
      };
      const attached = await attachMultipartUploadIdForUser(
        upload.id,
        session.userId,
        multipart.multipartUploadId,
      );
      if (attached) {
        upload = attached;
      } else {
        await abortPrivateMultipartUpload(createdMultipart).catch(() => undefined);
        createdMultipart = undefined;
        const latest = await getClipUploadForUser(upload.id, session.userId);
        if (!latest?.multipartUploadId || latest.state !== "uploading") {
          return NextResponse.json(
            { error: "上传会话状态已变化，请重新开始" },
            { status: 409 },
          );
        }
        upload = latest;
      }
    }

    return NextResponse.json({
      upload: uploadResponse(upload),
      partSize: CLIP_MULTIPART_PART_BYTES,
      maxBytes: CLIP_MAX_UPLOAD_BYTES,
      resumed: !createdHere,
    });
  } catch (error) {
    if (createdMultipart) {
      await abortPrivateMultipartUpload(createdMultipart).catch(() => undefined);
    }
    if (createdHere && uploadId) {
      await failClipUploadForUser(
        uploadId,
        session.userId,
        "无法初始化私有上传会话",
      ).catch(() => undefined);
    }
    return initErrorResponse(error);
  }
}
