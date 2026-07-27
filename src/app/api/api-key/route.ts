import { NextRequest, NextResponse } from "next/server";
import {
  AccountApiKeyError,
  getAccountApiKeyMetadata,
  type AccountApiPrincipal,
} from "@/lib/public-api/account-keys";
import {
  inactiveSessionResponse,
  resolveRequestSession,
} from "@/lib/user-session";

// GET /api/api-key — key metadata only (never the full key).
// Contract: .team/contracts/assets-menu-i18n.md
export async function GET(req: NextRequest) {
  const session = await resolveRequestSession(req);
  if (!session.ok) return inactiveSessionResponse(session);
  const principal: AccountApiPrincipal | null =
    session.kind === "user" && session.userId
      ? { type: "user", id: session.userId }
      : null;
  if (!principal) {
    return NextResponse.json(
      { error: "仅登录用户可以生成 API 密钥" },
      { status: session.kind === "access" ? 403 : 401 },
    );
  }

  try {
    const metadata = await getAccountApiKeyMetadata(principal);
    return NextResponse.json(metadata);
  } catch (err) {
    console.error("[api-key] GET failed:", String(err));
    const status = err instanceof AccountApiKeyError ? err.status : 500;
    const error = err instanceof AccountApiKeyError ? err.message : "密钥服务暂时不可用";
    return NextResponse.json({ error }, { status });
  }
}
