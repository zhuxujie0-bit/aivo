import { NextRequest, NextResponse } from "next/server";
import {
  inactiveSessionResponse,
  resolveRequestSession,
} from "@/lib/user-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (
    process.env.NODE_ENV === "development" &&
    process.env.DEV_AUTH_BYPASS === "1"
  ) {
    return NextResponse.json({ ok: true, developmentBypass: true });
  }

  const session = await resolveRequestSession(req);
  if (!session.ok) return inactiveSessionResponse(session);

  return NextResponse.json({ ok: true });
}
