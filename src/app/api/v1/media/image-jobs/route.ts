import { NextRequest, NextResponse } from "next/server";
import {
  parseCreatePosterJobCommand,
  PublicApiError,
  requireIdempotencyKey,
} from "@/lib/public-api/contracts";
import { submitPosterJob } from "@/lib/public-api/media-job-service";
import {
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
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
  console.error("[public-media-api] create job failed", error);
  return NextResponse.json(
    { code: "AIVO_INTERNAL_ERROR", error: "AIVO media request failed" },
    { status: 500 },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const principal = await requirePublicApiPrincipal(request.headers);
    requirePublicApiScope(principal, PUBLIC_MEDIA_POSTER_WRITE_SCOPE);
    const command = parseCreatePosterJobCommand(await request.json());
    const idempotencyKey = requireIdempotencyKey(
      request.headers.get("idempotency-key"),
    );
    const submitted = await submitPosterJob(principal, command, idempotencyKey);
    return NextResponse.json(submitted.job, {
      status: submitted.replayed ? 200 : 202,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
