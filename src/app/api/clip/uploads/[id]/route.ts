import { NextRequest, NextResponse } from "next/server";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import { getClipUploadForUser } from "@/lib/clip-large-upload-store";
import {
  ClipPrivateStorageConfigurationError,
  assertPrivateClipStorageConfigured,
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

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  if (!getPool()) return unavailable();

  try {
    assertPrivateClipStorageConfigured();
    const { id } = await context.params;
    if (!id) return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
    await ensureClipLargeUploadSchema();
    const upload = await getClipUploadForUser(id, session.userId);
    if (!upload) return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
    return NextResponse.json({
      upload: {
        id: upload.id,
        state: upload.state,
        progress: upload.progress,
        phase: upload.phase,
        message: upload.message,
        error: upload.error,
        expectedBytes: upload.expectedBytes,
        receivedBytes: upload.receivedBytes,
      },
    });
  } catch (error) {
    if (error instanceof ClipPrivateStorageConfigurationError) return unavailable();
    console.error(
      "[clip-uploads/:id] failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return unavailable();
  }
}
