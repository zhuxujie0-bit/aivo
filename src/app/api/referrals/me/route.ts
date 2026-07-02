import { NextRequest, NextResponse } from "next/server";
import { referralCodeFor, getReferralStats } from "@/lib/referrals";
import { verifyUid } from "@/lib/session-cookie";

export const runtime = "nodejs";

// GET /api/referrals/me — 当前登录用户的真实邀请码 + 邀请统计（invite 页用）。
// 自守卫：无（或伪造/未签名）engintel_uid → 401，与 /api/credits/ledger 一致；前端据此跳登录。
// 故意不放进 proxy.ts PROTECTED_PREFIXES（避免被重定向、拿不到干净 401）。
function getUserId(req: NextRequest): string | null {
  return verifyUid(
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value,
  );
}

export async function GET(req: NextRequest) {
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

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
