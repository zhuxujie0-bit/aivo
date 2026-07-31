import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ClipUploadValidationError,
  assertClipMultipartLayout,
  assertClipPartNumber,
  assertClipVideoMime,
  decideClipUploadLifecycle,
  multipartPartCount,
  type ClipRemoteUploadPart,
  type ClipUploadPart,
  type ClipUploadRecord,
} from "@/lib/clip-large-upload-contract";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import {
  claimClipUploadCompletionForUser,
  completeClipUploadForUser,
  failClipUploadForUser,
  getClipUploadForUser,
  releaseClipUploadCompletionForUser,
  type ClipCompletionClaimStatus,
  type ClipUploadClaimResult,
} from "@/lib/clip-large-upload-store";
import {
  ClipPrivateStorageConfigurationError,
  assertPrivateClipStorageConfigured,
  completePrivateMultipartUpload,
  deletePrivateClipObject,
  headPrivateClipObject,
  isPrivateClipMultipartMissing,
  isPrivateClipObjectMissing,
  listPrivateMultipartParts,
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

async function readCompletedObject(
  objectKey: string,
): Promise<{ bytes: number; contentType: string } | null> {
  try {
    return await headPrivateClipObject(objectKey);
  } catch (error) {
    if (isPrivateClipObjectMissing(error)) return null;
    throw error;
  }
}

function validateCompletedObject(
  expectedBytes: number,
  completed: { bytes: number; contentType: string },
): string | null {
  if (completed.bytes !== expectedBytes) {
    return "对象大小与声明不一致";
  }
  try {
    assertClipVideoMime(completed.contentType);
    return null;
  } catch {
    return "对象存储返回了非视频内容";
  }
}

type CompletionUpload = Pick<
  ClipUploadRecord,
  | "id"
  | "userId"
  | "objectKey"
  | "multipartUploadId"
  | "expectedBytes"
  | "completedParts"
>;

type CompletionReadyUpload = Pick<
  ClipUploadRecord,
  "id" | "state" | "expectedBytes" | "receivedBytes"
>;

export interface CompletionDependencies {
  headObject(objectKey: string): Promise<{ bytes: number; contentType: string } | null>;
  listParts(input: {
    objectKey: string;
    multipartUploadId: string;
  }): Promise<ClipRemoteUploadPart[]>;
  completeMultipart(input: {
    objectKey: string;
    multipartUploadId: string;
    parts: ClipUploadPart[];
  }): Promise<{ bytes: number; contentType: string }>;
  markReady(
    id: string,
    userId: string,
    receivedBytes: number,
  ): Promise<CompletionReadyUpload | null>;
  getUpload(id: string, userId: string): Promise<CompletionReadyUpload | null>;
  releaseClaim(
    id: string,
    userId: string,
    claimId: string,
  ): Promise<unknown>;
  deleteObject(objectKey: string): Promise<void>;
  failUpload(
    id: string,
    userId: string,
    message: string,
  ): Promise<unknown>;
}

export async function completeClaimedClipUpload(input: {
  upload: CompletionUpload;
  userId: string;
  claimId: string;
  claimStatus: "claimed" | "reconcile" | "expired";
  submittedParts: ClipUploadPart[];
  dependencies: CompletionDependencies;
}): Promise<
  | { kind: "ready"; upload: CompletionReadyUpload }
  | { kind: "pending" }
  | { kind: "expired" }
  | { kind: "invalid" }
  | { kind: "conflict" }
> {
  const {
    upload,
    userId,
    claimId,
    claimStatus,
    submittedParts,
    dependencies,
  } = input;
  const multipartUploadId = upload.multipartUploadId;
  if (!multipartUploadId) return { kind: "conflict" };

  const completionParts =
    upload.completedParts.length > 0 ? upload.completedParts : submittedParts;
  let completed = await dependencies.headObject(upload.objectKey);
  if (!completed && claimStatus === "expired") {
    return { kind: "expired" };
  }
  if (!completed && claimStatus === "reconcile") {
    return { kind: "pending" };
  }

  if (!completed) {
    try {
      const remoteParts = await dependencies.listParts({
        objectKey: upload.objectKey,
        multipartUploadId,
      });
      assertClipMultipartLayout(
        upload.expectedBytes,
        completionParts,
        remoteParts,
      );
      completed = await dependencies.completeMultipart({
        objectKey: upload.objectKey,
        multipartUploadId,
        parts: completionParts,
      });
    } catch (error) {
      if (error instanceof ClipUploadValidationError) {
        await dependencies.releaseClaim(upload.id, userId, claimId);
        throw error;
      }
      if (isPrivateClipMultipartMissing(error)) {
        completed = await dependencies.headObject(upload.objectKey);
      }
      if (!completed) throw error;
    }
  }

  const validationError = validateCompletedObject(
    upload.expectedBytes,
    completed,
  );
  if (validationError) {
    await dependencies.deleteObject(upload.objectKey).catch(() => undefined);
    await dependencies.failUpload(upload.id, userId, validationError);
    return { kind: "invalid" };
  }

  const ready = await dependencies.markReady(
    upload.id,
    userId,
    completed.bytes,
  );
  if (ready) return { kind: "ready", upload: ready };

  const latest = await dependencies.getUpload(upload.id, userId);
  if (latest?.state === "ready") {
    return { kind: "ready", upload: latest };
  }
  return { kind: "conflict" };
}

const completionDependencies: CompletionDependencies = {
  headObject: readCompletedObject,
  listParts: listPrivateMultipartParts,
  completeMultipart: completePrivateMultipartUpload,
  markReady: completeClipUploadForUser,
  getUpload: getClipUploadForUser,
  releaseClaim: releaseClipUploadCompletionForUser,
  deleteObject: deletePrivateClipObject,
  failUpload: failClipUploadForUser,
};

type RouteUserResolution =
  | { userId: string }
  | { response: Response };

export interface CompleteClipUploadRouteDependencies {
  resolveUser(req: Request): Promise<RouteUserResolution>;
  hasDatabase(): boolean;
  assertStorage(): void;
  ensureSchema(): Promise<void>;
  getUpload(id: string, userId: string): Promise<ClipUploadRecord | null>;
  claimCompletion(
    id: string,
    userId: string,
    claimId: string,
    parts: ClipUploadPart[],
  ): Promise<ClipUploadClaimResult<ClipCompletionClaimStatus>>;
  createClaimId(): string;
  completionDependencies: CompletionDependencies;
}

const defaultRouteDependencies: CompleteClipUploadRouteDependencies = {
  resolveUser: async (req) => {
    const session = await resolveActiveUserSession(req as NextRequest);
    if (!session.ok || !session.userId) {
      return { response: inactiveSessionResponse(session) };
    }
    return { userId: session.userId };
  },
  hasDatabase: () => Boolean(getPool()),
  assertStorage: assertPrivateClipStorageConfigured,
  ensureSchema: ensureClipLargeUploadSchema,
  getUpload: getClipUploadForUser,
  claimCompletion: claimClipUploadCompletionForUser,
  createClaimId: randomUUID,
  completionDependencies,
};

export function createCompleteClipUploadHandler(
  dependencies: CompleteClipUploadRouteDependencies,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const user = await dependencies.resolveUser(req);
    if ("response" in user) return user.response;
    if (!dependencies.hasDatabase()) return unavailable();

    try {
      dependencies.assertStorage();
      const body = (await req.json()) as {
        uploadId?: unknown;
        parts?: unknown;
      };
      const uploadId =
        typeof body.uploadId === "string" ? body.uploadId.trim() : "";
      if (!uploadId) {
        return NextResponse.json({ error: "uploadId 无效" }, { status: 400 });
      }
      await dependencies.ensureSchema();
      const existing = await dependencies.getUpload(uploadId, user.userId);
      if (!existing) {
        return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
      }
      const lifecycle = decideClipUploadLifecycle(
        existing,
        user.userId,
        "complete",
      );
      if (lifecycle === "already-ready") {
        return NextResponse.json({ upload: publicUpload(existing) });
      }
      if (
        lifecycle !== "claim" &&
        lifecycle !== "reconcile" &&
        lifecycle !== "expired"
      ) {
        return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
      }
      if (!existing.multipartUploadId) {
        return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
      }

      const parts = validateParts(body.parts, existing.expectedBytes);
      const claimId = dependencies.createClaimId();
      const claim = await dependencies.claimCompletion(
        uploadId,
        user.userId,
        claimId,
        parts,
      );
      if (claim.status === "missing" || !claim.upload) {
        return NextResponse.json({ error: "上传记录不存在" }, { status: 404 });
      }
      if (claim.status === "ready") {
        return NextResponse.json({ upload: publicUpload(claim.upload) });
      }
      if (claim.status === "conflict") {
        return NextResponse.json({ error: "上传会话状态无效" }, { status: 409 });
      }

      const upload = claim.upload;
      const result = await completeClaimedClipUpload({
        upload,
        userId: user.userId,
        claimId,
        claimStatus: claim.status,
        submittedParts: parts,
        dependencies: dependencies.completionDependencies,
      });
      if (result.kind === "expired") {
        return NextResponse.json({ error: "上传会话已过期" }, { status: 409 });
      }
      if (result.kind === "pending") {
        return NextResponse.json(
          { error: "上传正在完成，请稍后重试" },
          { status: 409 },
        );
      }
      if (result.kind === "invalid") {
        return NextResponse.json(
          { error: "上传结果校验失败，请重新上传" },
          { status: 409 },
        );
      }
      if (result.kind === "conflict") {
        return NextResponse.json(
          { error: "上传会话状态已变化" },
          { status: 409 },
        );
      }
      return NextResponse.json({ upload: publicUpload(result.upload) });
    } catch (error) {
      if (error instanceof SyntaxError) {
        return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
      }
      if (error instanceof ClipUploadValidationError) {
        return NextResponse.json(
          { error: error.message },
          { status: error.status },
        );
      }
      if (error instanceof ClipPrivateStorageConfigurationError) {
        return unavailable();
      }
      console.error(
        "[clip-uploads/complete] failed:",
        error instanceof Error ? error.name : "unknown_error",
      );
      return unavailable();
    }
  };
}

export async function POST(req: NextRequest) {
  return createCompleteClipUploadHandler(defaultRouteDependencies)(req);
}
