import { NextRequest, NextResponse } from "next/server";
import { PublicApiError } from "@/lib/public-api/contracts";
import { cancelPublicMediaJob } from "@/lib/public-api/media-job-service";
import {
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  requirePublicApiPrincipal,
  requirePublicApiScope,
} from "@/lib/public-api/service-auth";
import { ServiceMediaError } from "@/lib/service-media/contracts";
import {
  accountMediaPrincipalFromPublicPrincipal,
  requireAccountMediaWriteScope,
} from "@/lib/service-media/auth";
import { refundServiceMediaJobIfNeeded } from "@/lib/service-media/billing";
import { classifyMediaJobRoute } from "@/lib/service-media/route-boundary";
import { cancelServiceMediaJob, findServiceMediaJob } from "@/lib/service-media/store";

export const runtime = "nodejs";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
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
  if (routeKind === "legacy-public-poster") {
    try {
      requirePublicApiScope(publicPrincipal, PUBLIC_MEDIA_POSTER_WRITE_SCOPE);
      return NextResponse.json(await cancelPublicMediaJob(publicPrincipal, id));
    } catch (error) {
      return legacyErrorResponse(error);
    }
  }

  try {
    const principal = accountMediaPrincipalFromPublicPrincipal(request.headers, publicPrincipal);
    const job = await findServiceMediaJob(principal, id);
    if (!job) throw new ServiceMediaError("JOB_NOT_FOUND", 404, "Media job was not found");
    requireAccountMediaWriteScope(principal, job.operation);
    const cancelledJob = await cancelServiceMediaJob(principal, id);
    await refundServiceMediaJobIfNeeded(job.id);
    return NextResponse.json({
      id: cancelledJob.id,
      state: cancelledJob.state,
      operation: cancelledJob.operation,
      created_at: cancelledJob.createdAt,
      status_url: `/api/v1/media/jobs/${cancelledJob.id}`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
