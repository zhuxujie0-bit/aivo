import { NextRequest, NextResponse } from "next/server";
import { PublicApiError } from "@/lib/public-api/contracts";
import { cancelPublicMediaJob } from "@/lib/public-api/media-job-service";
import {
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  PUBLIC_MEDIA_VIDEO_WRITE_SCOPE,
  requireAnyPublicApiScope,
  requirePublicApiPrincipal,
} from "@/lib/public-api/service-auth";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PublicApiError) {
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status: error.status },
    );
  }
  console.error("[public-media-api] cancel job failed", error);
  return NextResponse.json(
    { code: "AIVO_INTERNAL_ERROR", error: "AIVO media request failed" },
    { status: 500 },
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const principal = await requirePublicApiPrincipal(request.headers);
    requireAnyPublicApiScope(principal, [
      PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
      PUBLIC_MEDIA_VIDEO_WRITE_SCOPE,
    ]);
    const { id } = await context.params;
    return NextResponse.json(await cancelPublicMediaJob(principal, id));
  } catch (error) {
    return errorResponse(error);
  }
}
