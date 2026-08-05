import { NextRequest, NextResponse } from "next/server";
import { buildServiceMediaOpenApiDocument } from "@/lib/service-media/openapi";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest): NextResponse {
  if (process.env.AIVO_OPENAPI_DOCS_ENABLED !== "true") {
    return NextResponse.json({ code: "DOCS_DISABLED", error: "Service API documentation is disabled" }, { status: 404 });
  }

  return NextResponse.json(buildServiceMediaOpenApiDocument(request.nextUrl.origin));
}
