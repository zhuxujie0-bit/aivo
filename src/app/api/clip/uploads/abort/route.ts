import { NextRequest } from "next/server";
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
import {
  createAbortClipUploadHandler,
  type AbortClipUploadRouteDependencies,
} from "@/lib/clip-upload-abort";

export const runtime = "nodejs";
export const maxDuration = 30;

const defaultRouteDependencies: AbortClipUploadRouteDependencies = {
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
  claimCancellation: claimClipUploadCancellationForUser,
  abortMultipart: abortPrivateMultipartUpload,
  clearMultipart: clearClipUploadMultipartForUser,
  isMultipartMissing: isPrivateClipMultipartMissing,
};

export async function POST(req: NextRequest) {
  return createAbortClipUploadHandler(defaultRouteDependencies)(req);
}
