import { NextRequest, NextResponse } from "next/server";
import { listCreditLedger } from "@/lib/credits";
import { verifyUid } from "@/lib/session-cookie";

export const runtime = "nodejs";

// GET /api/credits/ledger — 当前登录用户的算力使用明细（充值 + 扣费流水）。
// 自守卫：无（或伪造/未签名）engintel_uid → 验签失败 → 401（与 /api/user/me 一致，
// 前端据此跳登录），因此不放进 proxy.ts 的 PROTECTED_PREFIXES（避免被重定向、拿不到干净 401）。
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
  const entries = await listCreditLedger(userId, 100);
  return NextResponse.json({ entries });
}
