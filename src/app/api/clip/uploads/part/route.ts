import { Readable } from "node:stream";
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
  isVpsClipStorageDriver,
  writePrivateMultipartPart,
} from "@/lib/clip-private-storage";
import { getPool } from "@/lib/pg";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const runtime = "nodejs";
export const maxDuration = 300;

function unavailable(): NextResponse {
  return NextResponse.json(
    { error: "大文件上传服务暂不可用，请稍后重试" },
    { status: 503 },
  );
}

export async function PUT(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  if (!getPool()) return unavailable();

  try {
    assertPrivateClipStorageConfigured();
    if (!isVpsClipStorageDriver()) return unavailable();
    const uploadId = req.nextUrl.searchParams.get("uploadId")?.trim() || "";
    const partNumber = Number(req.nextUrl.searchParams.get("partNumber"));
    if (!uploadId) {
      return NextResponse.json({ error: "uploadId 无效" }, { status: 400 });
    }
    if (!req.body) {
      return NextResponse.json({ error: "分片内容为空" }, { status: 400 });
    }

    await ensureClipLargeUploadSchema();
    const upload = await getClipUploadForUser(uploadId, session.userId);
    if (!upload) return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
    const lifecycle = decideClipUploadLifecycle(upload, session.userId, "part-url");
    if (lifecycle === "expired") {
      return NextResponse.json({ error: "上传会话已过期" }, { status: 409 });
    }
    if (lifecycle !== "allow" || !upload.multipartUploadId) {
      return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
    }
    assertClipPartNumber(partNumber, upload.expectedBytes);

    const written = await writePrivateMultipartPart({
      objectKey: upload.objectKey,
      multipartUploadId: upload.multipartUploadId,
      expectedBytes: upload.expectedBytes,
      partNumber,
      body: Readable.fromWeb(
        req.body as Parameters<typeof Readable.fromWeb>[0],
      ),
    });
    return new NextResponse(null, {
      status: 200,
      headers: {
        ETag: written.etag,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ClipUploadValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof ClipPrivateStorageConfigurationError) return unavailable();
    console.error(
      "[clip-uploads/part] failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return NextResponse.json({ error: "分片写入失败，请重试" }, { status: 409 });
  }
}
