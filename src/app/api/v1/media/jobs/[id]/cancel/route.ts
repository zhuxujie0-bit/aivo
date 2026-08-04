import { NextRequest, NextResponse } from "next/server";
import { PublicApiError } from "@/lib/public-api/contracts";
import { cancelPublicMediaJob } from "@/lib/public-api/media-job-service";
import {
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  requirePublicApiPrincipal,
  requirePublicApiScope,
} from "@/lib/public-api/service-auth";
import { ServiceMediaError } from "@/lib/service-media/contracts";
import { requireServiceAuth } from "@/lib/service-media/auth";
import { cancelServiceMediaJob } from "@/lib/service-media/store";

export const runtime = "nodejs";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof ServiceMediaError) {
    if (error.code === "JOB_NOT_CANCELLABLE") {
      return NextResponse.json({ code: "JOB_NOT_CANCELLABLE", error: error.message }, { status: error.status });
    }
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  console.error("[service-media] cancel job failed", error);
  return NextResponse.json({ code: "PROVIDER_REQUEST_FAILED", error: "Media task could not be cancelled" }, { status: 502 });
}

function legacyErrorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  console.error("[public-media-api] cancel job failed", error);
  return NextResponse.json({ code: "AIVO_INTERNAL_ERROR", error: "AIVO media request failed" }, { status: 500 });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!request.headers.has("X-AIVO-Workspace")) {
    try {
      const principal = await requirePublicApiPrincipal(request.headers);
      requirePublicApiScope(principal, PUBLIC_MEDIA_POSTER_WRITE_SCOPE);
      return NextResponse.json(await cancelPublicMediaJob(principal, id));
    } catch (error) {
      return legacyErrorResponse(error);
    }
  }

  try {
    const principal = requireServiceAuth(request.headers);
    const job = await cancelServiceMediaJob(principal, id);
    return NextResponse.json({
      id: job.id,
      state: job.state,
      operation: job.operation,
      created_at: job.createdAt,
      status_url: `/api/v1/media/jobs/${job.id}`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
