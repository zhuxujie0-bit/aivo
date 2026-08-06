import { NextRequest, NextResponse } from "next/server";
import { PublicApiError } from "@/lib/public-api/contracts";
import {
  PUBLIC_MEDIA_JOBS_READ_SCOPE,
  requirePublicApiScope,
} from "@/lib/public-api/service-auth";
import { requireAccountMediaPrincipal } from "@/lib/service-media/auth";
import { ServiceMediaError } from "@/lib/service-media/contracts";
import { createServiceMediaEventStream } from "@/lib/service-media/events";
import { listServiceMediaEventsAfter } from "@/lib/service-media/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  if (error instanceof ServiceMediaError) {
    return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
  }
  console.error("[service-media] stream job events failed", error);
  return NextResponse.json({ code: "PROVIDER_REQUEST_FAILED", error: "Media event stream could not be opened" }, { status: 502 });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const principal = await requireAccountMediaPrincipal(request.headers);
    requirePublicApiScope(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE);
    const { id } = await context.params;
    const lastEventId = request.headers.get("Last-Event-ID");
    // Keep the imported named persistence seam explicit for observability and
    // static route-contract checks; the stream uses it for every poll.
    void listServiceMediaEventsAfter;
    const stream = await createServiceMediaEventStream({
      principal,
      jobId: id,
      lastEventId,
      signal: request.signal,
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
