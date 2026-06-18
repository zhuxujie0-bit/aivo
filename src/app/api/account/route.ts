import { NextRequest, NextResponse } from "next/server";
import { findUserById } from "@/lib/supabase";
import { verifyUid } from "@/lib/session-cookie";

// GET /api/account — current logged-in user for the account modal.
// Contract: .team/contracts/sms-accounts.md · .team/contracts/signed-session.md
// Auth: PROTECTED (registered in proxy.ts PROTECTED_PREFIXES — requires
// szyqai_auth). Identifies the user via the httpOnly, HMAC-SIGNED engintel_uid cookie.
//
// An access-code session (or a forged/stale unsigned cookie) passes the proxy gate
// but fails verifyUid → 401 (clean, not a crash). AccountModal treats 401 as "no
// real account".
export async function GET(req: NextRequest) {
  const uid = verifyUid(req.cookies.get("engintel_uid")?.value);
  if (!uid) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  let user;
  try {
    user = await findUserById(uid);
  } catch (err) {
    console.error("[account] lookup failed:", String(err));
    return NextResponse.json({ error: "获取账户信息失败" }, { status: 500 });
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
