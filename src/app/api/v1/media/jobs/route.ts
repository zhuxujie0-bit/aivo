import { NextRequest, NextResponse } from "next/server";
import {
  parseCreateServiceMediaJob,
  parseIdempotencyKey,
  ServiceMediaError,
} from "@/lib/service-media/contracts";
import { requireServiceAuth } from "@/lib/service-media/auth";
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
    const principal = requireServiceAuth(request.headers);
    const idempotencyKey = parseIdempotencyKey(request.headers.get("Idempotency-Key"));
    const command = parseCreateServiceMediaJob(await request.json());
    const { job, replayed } = await createOrReplayServiceMediaJob(principal, command, idempotencyKey);
    if (!replayed) scheduleServiceMediaJob(job.id);

    if (!replayed) {
      return NextResponse.json(jobEnvelope(job), { status: 202 });
    }
    return NextResponse.json(jobEnvelope(job), { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
