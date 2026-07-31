import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import {
  claimClipUploadCompletionForUser,
  completeClipUploadForUser,
  failClipUploadForUser,
  getClipUploadForUser,
  releaseClipUploadCompletionForUser,
} from "@/lib/clip-large-upload-store";
import {
  assertPrivateClipStorageConfigured,
  completePrivateMultipartUpload,
  deletePrivateClipObject,
  headPrivateClipObject,
  isPrivateClipMultipartMissing,
  isPrivateClipObjectMissing,
  listPrivateMultipartParts,
} from "@/lib/clip-private-storage";
import {
  createCompleteClipUploadHandler,
  type CompleteClipUploadRouteDependencies,
  type CompletionDependencies,
} from "@/lib/clip-upload-completion";
import { getPool } from "@/lib/pg";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const runtime = "nodejs";
export const maxDuration = 60;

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

export async function POST(req: NextRequest) {
  return createCompleteClipUploadHandler(defaultRouteDependencies)(req);
}
