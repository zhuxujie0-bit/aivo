import { NextRequest, NextResponse } from "next/server";
import { decideClipUploadLifecycle } from "@/lib/clip-large-upload-contract";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import {
  claimClipUploadCancellationForUser,
  clearClipUploadMultipartForUser,
} from "@/lib/clip-large-upload-store";
import {
  ClipPrivateStorageConfigurationError,
  abortPrivateMultipartUpload,
  assertPrivateClipStorageConfigured,
  isPrivateClipMultipartMissing,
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
    const body = (await req.json()) as { uploadId?: unknown };
    const uploadId = typeof body.uploadId === "string" ? body.uploadId.trim() : "";
    if (!uploadId) {
      return NextResponse.json({ error: "uploadId 无效" }, { status: 400 });
    }
    await ensureClipLargeUploadSchema();
    const claim = await claimClipUploadCancellationForUser(
      uploadId,
      session.userId,
    );
    if (claim.status === "missing" || !claim.upload) {
      return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
    }
    const lifecycle = decideClipUploadLifecycle(
      claim.upload,
      session.userId,
      "abort",
    );
    if (lifecycle !== "already-cancelled" && lifecycle !== "cleanup") {
      return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
    }
    const upload = claim.upload;
    if (upload.multipartUploadId) {
      try {
        await abortPrivateMultipartUpload({
          objectKey: upload.objectKey,
          multipartUploadId: upload.multipartUploadId,
        });
      } catch (error) {
        if (!isPrivateClipMultipartMissing(error)) throw error;
      }
      await clearClipUploadMultipartForUser(upload.id, session.userId);
    }
    return NextResponse.json({
      upload: { id: upload.id, state: upload.state },
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
    }
    if (error instanceof ClipPrivateStorageConfigurationError) return unavailable();
    console.error(
      "[clip-uploads/abort] failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return unavailable();
  }
}
