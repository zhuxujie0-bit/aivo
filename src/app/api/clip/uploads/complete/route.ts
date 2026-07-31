import { NextRequest, NextResponse } from "next/server";
import {
  ClipUploadValidationError,
  assertClipPartNumber,
  assertClipVideoMime,
  multipartPartCount,
  type ClipUploadPart,
} from "@/lib/clip-large-upload-contract";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import {
  completeClipUploadForUser,
  failClipUploadForUser,
  getClipUploadForUser,
} from "@/lib/clip-large-upload-store";
import {
  ClipPrivateStorageConfigurationError,
  assertPrivateClipStorageConfigured,
  completePrivateMultipartUpload,
  deletePrivateClipObject,
} from "@/lib/clip-private-storage";
import { getPool } from "@/lib/pg";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const runtime = "nodejs";
export const maxDuration = 60;

function unavailable(): NextResponse {
  return NextResponse.json(
    { error: "大文件上传服务暂不可用，请稍后重试" },
    { status: 503 },
  );
}

function validateParts(value: unknown, expectedBytes: number): ClipUploadPart[] {
  if (!Array.isArray(value)) {
    throw new ClipUploadValidationError("分片列表无效");
  }
  const expectedCount = multipartPartCount(expectedBytes);
  if (value.length !== expectedCount) {
    throw new ClipUploadValidationError("分片数量与视频大小不匹配", 413);
  }
  const parts = value.map((raw) => {
    if (!raw || typeof raw !== "object") {
      throw new ClipUploadValidationError("分片信息无效");
    }
    const record = raw as Record<string, unknown>;
    const partNumber = Number(record.partNumber);
    const etag = typeof record.etag === "string" ? record.etag.trim() : "";
    assertClipPartNumber(partNumber, expectedBytes);
    if (!etag || etag.length > 200) {
      throw new ClipUploadValidationError("分片 ETag 无效");
    }
    return { partNumber, etag };
  });
  parts.sort((a, b) => a.partNumber - b.partNumber);
  if (parts.some((part, index) => part.partNumber !== index + 1)) {
    throw new ClipUploadValidationError("分片编号必须连续且不能重复", 413);
  }
  return parts;
}

function publicUpload(upload: {
  id: string;
  state: string;
  expectedBytes: number;
  receivedBytes: number;
}) {
  return {
    id: upload.id,
    state: upload.state,
    expectedBytes: upload.expectedBytes,
    receivedBytes: upload.receivedBytes,
  };
}

export async function POST(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  if (!getPool()) return unavailable();

  try {
    assertPrivateClipStorageConfigured();
    const body = (await req.json()) as { uploadId?: unknown; parts?: unknown };
    const uploadId = typeof body.uploadId === "string" ? body.uploadId.trim() : "";
    if (!uploadId) {
      return NextResponse.json({ error: "uploadId 无效" }, { status: 400 });
    }
    await ensureClipLargeUploadSchema();
    const upload = await getClipUploadForUser(uploadId, session.userId);
    if (!upload) return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
    if (upload.state !== "uploading" || !upload.multipartUploadId) {
      return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
    }
    const parts = validateParts(body.parts, upload.expectedBytes);
    const completed = await completePrivateMultipartUpload({
      objectKey: upload.objectKey,
      multipartUploadId: upload.multipartUploadId,
      parts,
    });
    const validBytes = completed.bytes === upload.expectedBytes;
    let validContentType = true;
    try {
      assertClipVideoMime(completed.contentType);
    } catch {
      validContentType = false;
    }
    if (!validBytes || !validContentType) {
      await deletePrivateClipObject(upload.objectKey).catch(() => undefined);
      await failClipUploadForUser(
        upload.id,
        session.userId,
        validBytes ? "对象存储返回了非视频内容" : "对象大小与声明不一致",
      );
      return NextResponse.json(
        { error: "上传结果校验失败，请重新上传" },
        { status: 409 },
      );
    }

    const ready = await completeClipUploadForUser(
      upload.id,
      session.userId,
      completed.bytes,
      parts,
    );
    if (!ready) {
      return NextResponse.json({ error: "上传会话状态已变化" }, { status: 409 });
    }
    return NextResponse.json({ upload: publicUpload(ready) });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
    }
    if (error instanceof ClipUploadValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof ClipPrivateStorageConfigurationError) return unavailable();
    console.error(
      "[clip-uploads/complete] failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return unavailable();
  }
}
