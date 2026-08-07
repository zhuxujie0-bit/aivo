import { NextRequest, NextResponse } from "next/server";
import {
  ClipUploadValidationError,
  assertClipPartNumber,
  decideClipUploadLifecycle,
} from "@/lib/clip-large-upload-contract";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import { getClipUploadForUser } from "@/lib/clip-large-upload-store";
import {
  ClipPrivateStorageConfigurationError,
  assertPrivateClipStorageConfigured,
  createPrivateUploadPartUrl,
  isVpsClipStorageDriver,
} from "@/lib/clip-private-storage";
import { getPool } from "@/lib/pg";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const runtime = "nodejs";
export const maxDuration = 30;

function unavailable(): NextResponse {
  return NextResponse.json(
    { error: "大文件上传服务暂不可用，请稍后重试" },
    { status: 503 },
  );
}

export async function POST(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  if (!getPool()) return unavailable();

  try {
    assertPrivateClipStorageConfigured();
    const body = (await req.json()) as { uploadId?: unknown; partNumber?: unknown };
    const uploadId = typeof body.uploadId === "string" ? body.uploadId.trim() : "";
    if (!uploadId) {
      return NextResponse.json({ error: "uploadId 无效" }, { status: 400 });
    }
    await ensureClipLargeUploadSchema();
    const upload = await getClipUploadForUser(uploadId, session.userId);
    if (!upload) return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
    const lifecycle = decideClipUploadLifecycle(
      upload,
      session.userId,
      "part-url",
    );
    if (lifecycle === "expired") {
      return NextResponse.json({ error: "上传会话已过期" }, { status: 409 });
    }
    if (lifecycle !== "allow" || !upload.multipartUploadId) {
      return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
    }

    const partNumber = Number(body.partNumber);
    assertClipPartNumber(partNumber, upload.expectedBytes);
    if (isVpsClipStorageDriver()) {
      return NextResponse.json({
        url: `/api/clip/uploads/part?uploadId=${encodeURIComponent(upload.id)}&partNumber=${partNumber}`,
      });
    }
    const signed = await createPrivateUploadPartUrl({
      objectKey: upload.objectKey,
      multipartUploadId: upload.multipartUploadId,
      partNumber,
    });
    return NextResponse.json(signed);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
    }
    if (error instanceof ClipUploadValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof ClipPrivateStorageConfigurationError) return unavailable();
    console.error(
      "[clip-uploads/part-url] failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return unavailable();
  }
}
