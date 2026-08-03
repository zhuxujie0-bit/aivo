import { NextResponse } from "next/server";
import { decideClipUploadLifecycle } from "@/lib/clip-large-upload-contract";
import type {
  ClipCancellationClaimStatus,
  ClipUploadClaimResult,
} from "@/lib/clip-large-upload-store";
import { ClipPrivateStorageConfigurationError } from "@/lib/clip-private-storage";

type RouteUserResolution =
  | { userId: string }
  | { response: Response };

export interface AbortClipUploadRouteDependencies {
  resolveUser(req: Request): Promise<RouteUserResolution>;
  hasDatabase(): boolean;
  assertStorage(): void;
  ensureSchema(): Promise<void>;
  claimCancellation(
    id: string,
    userId: string,
  ): Promise<ClipUploadClaimResult<ClipCancellationClaimStatus>>;
  abortMultipart(input: {
    objectKey: string;
    multipartUploadId: string;
  }): Promise<void>;
  clearMultipart(id: string, userId: string): Promise<unknown>;
  isMultipartMissing(error: unknown): boolean;
}

function unavailable(): NextResponse {
  return NextResponse.json(
    { error: "大文件上传服务暂不可用，请稍后重试" },
    { status: 503 },
  );
}

export function createAbortClipUploadHandler(
  dependencies: AbortClipUploadRouteDependencies,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const user = await dependencies.resolveUser(req);
    if ("response" in user) return user.response;
    if (!dependencies.hasDatabase()) return unavailable();

    try {
      dependencies.assertStorage();
      const body = (await req.json()) as { uploadId?: unknown };
      const uploadId =
        typeof body.uploadId === "string" ? body.uploadId.trim() : "";
      if (!uploadId) {
        return NextResponse.json({ error: "uploadId 无效" }, { status: 400 });
      }
      await dependencies.ensureSchema();
      const claim = await dependencies.claimCancellation(uploadId, user.userId);
      if (claim.status === "missing" || !claim.upload) {
        return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
      }
      const lifecycle = decideClipUploadLifecycle(
        claim.upload,
        user.userId,
        "abort",
      );
      if (lifecycle !== "already-cancelled" && lifecycle !== "cleanup") {
        return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
      }
      const upload = claim.upload;
      if (upload.multipartUploadId) {
        try {
          await dependencies.abortMultipart({
            objectKey: upload.objectKey,
            multipartUploadId: upload.multipartUploadId,
          });
        } catch (error) {
          if (!dependencies.isMultipartMissing(error)) throw error;
        }
        await dependencies.clearMultipart(upload.id, user.userId);
      }
      return NextResponse.json({
        upload: { id: upload.id, state: upload.state },
      });
    } catch (error) {
      if (error instanceof SyntaxError) {
        return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
      }
      if (error instanceof ClipPrivateStorageConfigurationError) {
        return unavailable();
      }
      console.error(
        "[clip-uploads/abort] failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
      return unavailable();
    }
  };
}
