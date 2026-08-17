import { NextRequest, NextResponse } from "next/server";
import {
  parseCreateVideoJobCommand,
  PublicApiError,
  requireIdempotencyKey,
} from "@/lib/public-api/contracts";
import { submitVideoJob } from "@/lib/public-api/media-job-service";
import {
  PUBLIC_MEDIA_VIDEO_WRITE_SCOPE,
  requirePublicApiPrincipal,
  requirePublicApiScope,
} from "@/lib/public-api/service-auth";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status: error.status },
    );
  }
  console.error("[public-media-api] create video job failed", error);
  return NextResponse.json(
    { code: "AIVO_INTERNAL_ERROR", error: "AIVO video request failed" },
    { status: 500 },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const principal = await requirePublicApiPrincipal(request.headers);
    requirePublicApiScope(principal, PUBLIC_MEDIA_VIDEO_WRITE_SCOPE);
    const command = parseCreateVideoJobCommand(await request.json());
    const idempotencyKey = requireIdempotencyKey(
      request.headers.get("idempotency-key"),
    );
    const submitted = await submitVideoJob(principal, command, idempotencyKey);
    return NextResponse.json(submitted.job, {
      status: submitted.replayed ? 200 : 202,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
