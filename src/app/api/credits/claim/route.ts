import { NextRequest, NextResponse } from "next/server";
import { claimWelcomeCredit } from "@/lib/credits";
import { verifyUid } from "@/lib/session-cookie";

export const runtime = "nodejs";

// POST /api/credits/claim — 当前登录用户一次性领取「欢迎算力」(+100)。
// 注册进 proxy.ts 的 PROTECTED_PREFIXES（/api/credits）。同时自守卫：无（或伪造/未签名）
// engintel_uid → 401，与 /api/credits/ledger、/api/user/me 一致，前端据此跳登录。
//
// 防重领：claim_welcome_credit() 用 users.welcome_credit_claimed_at 列幂等 —— 第二次调用
// credited=false、不再加算力，前端据此把按钮置「已领取」。
const WELCOME_CREDIT = 100; // 产品默认值（可调）。与 invite 双方奖励同为 100。

function getUserId(req: NextRequest): string | null {
  return verifyUid(
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value,
  );
}

export async function POST(req: NextRequest) {
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  try {
    const { credited, balance } = await claimWelcomeCredit(userId, WELCOME_CREDIT);
    // credited=true → 本次刚发放；false → 之前已领过。两种都回 200 + 最新余额，
    // 前端只需把余额刷新成 balance、按钮置「已领取」。
    return NextResponse.json({ ok: true, credited, balance, amount: WELCOME_CREDIT });
  } catch (err) {
    console.error("[credits/claim] failed:", (err as Error).message);
    return NextResponse.json({ error: "领取失败，请稍后再试" }, { status: 500 });
  }
}
