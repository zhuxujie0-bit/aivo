import { NextRequest, NextResponse } from "next/server";
import { listPaidPackageTitles } from "@/lib/credits";
import {
  inactiveSessionResponse,
  resolveRequestSession,
} from "@/lib/user-session";
import { devUserIdFallback } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";

export const runtime = "nodejs";

function hasSessionMarker(req: NextRequest): boolean {
  return Boolean(
    req.cookies.get("szyqai_auth")?.value ||
      req.cookies.get("engintel_uid")?.value ||
      req.cookies.get("szyqai_user_id")?.value ||
      req.cookies.get("engintel_access")?.value,
  );
}

export async function GET(req: NextRequest) {
  try {
    const session = await resolveRequestSession(req);
    const fallbackUserId = devUserIdFallback();

    if (!session.ok && !fallbackUserId) {
      if (!hasSessionMarker(req)) return NextResponse.json({ purchased: [] });
      return inactiveSessionResponse(session);
    }

    // Shared access-code accounts have no per-user purchase ledger.
    if (session.ok && session.kind === "access") {
      return NextResponse.json({ purchased: [] });
    }

    const userId = session.ok ? session.userId : fallbackUserId;
    if (!userId) return NextResponse.json({ purchased: [] });

    const purchased = await listPaidPackageTitles(userId);
    return NextResponse.json({ purchased });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
