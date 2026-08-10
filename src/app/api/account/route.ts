import { NextRequest, NextResponse } from "next/server";
import { findUserById } from "@/lib/supabase";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

function isDevelopmentAuthBypassEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "1";
}

function developmentAccountUser(userId: string) {
  return {
    phone: "本地测试账号",
    credits: 999999,
    createdAt: "2026-01-01T00:00:00.000Z",
    nickname: `本地测试账号 ${userId.slice(0, 8)}`,
  };
}

// GET /api/account — current logged-in user for the account modal.
// Contract: .team/contracts/sms-accounts.md · .team/contracts/signed-session.md
// Auth: PROTECTED (registered in proxy.ts PROTECTED_PREFIXES — requires
// szyqai_auth). Identifies the user via the httpOnly, HMAC-SIGNED engintel_uid cookie.
//
// An access-code session (or a forged/stale unsigned cookie) passes the proxy gate
// but fails verifyUid → 401 (clean, not a crash). AccountModal treats 401 as "no
// real account".
export async function GET(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);

  let user;
  try {
    user = await findUserById(session.userId);
  } catch (err) {
    console.error("[account] lookup failed:", String(err));
    return NextResponse.json({ error: "获取账户信息失败" }, { status: 500 });
  }

  if (!user && isDevelopmentAuthBypassEnabled()) {
    return NextResponse.json({ user: developmentAccountUser(session.userId) });
  }
  if (!user) {
    // Stale uid or missing user row — treat as not-logged-in for this account.
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  return NextResponse.json({
    user: {
      phone: user.phone,
      credits: user.credits,
      createdAt: user.created_at,
      nickname: user.nickname,
    },
  });
}
