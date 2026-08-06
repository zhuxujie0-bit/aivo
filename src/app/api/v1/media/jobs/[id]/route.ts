import { NextRequest, NextResponse } from "next/server";
import { PublicApiError } from "@/lib/public-api/contracts";
import { getPublicMediaJob } from "@/lib/public-api/media-job-service";
import {
  PUBLIC_MEDIA_JOBS_READ_SCOPE,
  requirePublicApiPrincipal,
  requirePublicApiScope,
} from "@/lib/public-api/service-auth";
import { publicJobResult, ServiceMediaError } from "@/lib/service-media/contracts";
import { accountMediaPrincipalFromPublicPrincipal } from "@/lib/service-media/auth";
import { classifyMediaJobRoute } from "@/lib/service-media/route-boundary";
import { findServiceMediaJob } from "@/lib/service-media/store";
import { scheduleServiceMediaJob } from "@/lib/service-media/runner";

export const runtime = "nodejs";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  if (error instanceof ServiceMediaError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  console.error("[service-media] get job failed", error);
  return NextResponse.json({ code: "PROVIDER_REQUEST_FAILED", error: "Media task could not be read" }, { status: 502 });
}

function legacyErrorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  console.error("[public-media-api] get job failed", error);
  return NextResponse.json({ code: "AIVO_INTERNAL_ERROR", error: "AIVO media request failed" }, { status: 500 });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  let publicPrincipal;
  try {
    publicPrincipal = await requirePublicApiPrincipal(request.headers);
  } catch (error) {
    return errorResponse(error);
  }

  const { id } = await context.params;
  let routeKind;
  try {
    routeKind = classifyMediaJobRoute(id, request.headers.get("X-AIVO-Workspace"));
  } catch (error) {
    return errorResponse(error);
  }
  // Existing public API clients do not send a workspace header. AIVOYA always
  // sends it with an account API key, so workspace media jobs cannot be
  // confused with a browser session or the older no-workspace poster API.
  if (routeKind === "legacy-public-poster") {
    try {
      requirePublicApiScope(publicPrincipal, PUBLIC_MEDIA_JOBS_READ_SCOPE);
      return NextResponse.json(await getPublicMediaJob(publicPrincipal, id));
    } catch (error) {
      return legacyErrorResponse(error);
    }
  }

  try {
    const principal = accountMediaPrincipalFromPublicPrincipal(request.headers, publicPrincipal);
    requirePublicApiScope(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE);
    const job = await findServiceMediaJob(principal, id);
    if (!job) throw new ServiceMediaError("JOB_NOT_FOUND", 404, "Media job was not found");
    // If a self-hosted process restarted after persistence but before its
    // in-process runner executed, AIVOYA's normal polling safely re-enqueues a
    // still-queued, charged job. Running or uncharged jobs are never resubmitted here.
    if (job.state === "queued" && job.creditState === "charged") scheduleServiceMediaJob(job.id);
    return NextResponse.json({
      id: job.id,
      state: job.state,
      operation: job.operation,
      created_at: job.createdAt,
      updated_at: job.updatedAt,
      status_url: `/api/v1/media/jobs/${job.id}`,
      ...(job.state === "succeeded" && job.result ? { result: publicJobResult(job.result) } : {}),
      ...(job.state === "failed" && job.errorCode ? { error: { code: job.errorCode, message: job.errorMessage } } : {}),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
