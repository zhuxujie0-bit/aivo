import { NextRequest, NextResponse } from "next/server";
import { PublicApiError } from "@/lib/public-api/contracts";
import {
  parseCreateServiceMediaJob,
  parseIdempotencyKey,
  ServiceMediaError,
} from "@/lib/service-media/contracts";
import { requireAccountMediaPrincipal, requireAccountMediaWriteScope } from "@/lib/service-media/auth";
import { chargeServiceMediaJob } from "@/lib/service-media/billing";
import { withServiceMediaJsonBody } from "@/lib/service-media/route-boundary";
import { createOrReplayServiceMediaJob, type ServiceMediaJob } from "@/lib/service-media/store";
import { scheduleServiceMediaJob } from "@/lib/service-media/runner";

export const runtime = "nodejs";

function statusUrl(id: string): string {
  return `/api/v1/media/jobs/${id}`;
}

function jobEnvelope(job: ServiceMediaJob) {
  return {
    id: job.id,
    state: job.state,
    operation: job.operation,
    created_at: job.createdAt,
    status_url: statusUrl(job.id),
  };
}

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  if (error instanceof ServiceMediaError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  console.error("[service-media] create job failed", error);
  return NextResponse.json(
    { code: "PROVIDER_REQUEST_FAILED", error: "Media task could not be created" },
    { status: 502 },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    return await withServiceMediaJsonBody(request, async (body) => {
      const principal = await requireAccountMediaPrincipal(request.headers);
      const idempotencyKey = parseIdempotencyKey(request.headers.get("Idempotency-Key"));
      const command = parseCreateServiceMediaJob(body);
      requireAccountMediaWriteScope(principal, command.operation);
      const { job, replayed } = await createOrReplayServiceMediaJob(principal, command, idempotencyKey);
      let chargedJob = job;
      if (replayed && job.creditState === "pending") {
        chargedJob = await chargeServiceMediaJob(job);
      }
      if (replayed && job.creditState === "unbilled") {
        chargedJob = await chargeServiceMediaJob(job);
      }
      if (!replayed) {
        chargedJob = await chargeServiceMediaJob(job);
        scheduleServiceMediaJob(chargedJob.id);
      }

      if (!replayed) {
        return NextResponse.json(jobEnvelope(chargedJob), { status: 202 });
      }
      return NextResponse.json(jobEnvelope(chargedJob), { status: 200 });
    });
  } catch (error) {
    return errorResponse(error);
  }
}
