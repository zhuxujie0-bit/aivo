import { NextRequest, NextResponse } from "next/server";
import { referralCodeFor, getReferralStats } from "@/lib/referrals";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export const runtime = "nodejs";

// GET /api/referrals/me — 当前登录用户的真实邀请码 + 邀请统计（invite 页用）。
// 自守卫：无（或伪造/未签名）engintel_uid → 401，与 /api/credits/ledger 一致；前端据此跳登录。
// 故意不放进 proxy.ts PROTECTED_PREFIXES（避免被重定向、拿不到干净 401）。
export async function GET(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const userId = session.userId;

  // 邀请码由 user_id 确定性派生（无需查库）；统计 fail-soft（库异常 → 全 0）。
  const code = referralCodeFor(userId);
  const stats = await getReferralStats(userId);
  const commissionFen = Number((stats as { commissionFen?: unknown }).commissionFen) || 0;
  return NextResponse.json({
    code,
    invitedCount: stats.invitedCount,
    creditsEarned: stats.creditsEarned,
    commissionFen,
    stats: {
      commissionFen,
    },
  });
}
