// 算力扣费守卫 —— 各生成路由共用的小封装，避免到处复制粘贴。
//
// 策略：调 fal/OpenAI 之前先扣费；失败则退款。
//   · 余额不足 → HTTP 402 { error:"insufficient_credits", balance, needed }。
//   · 身份：szyqai_user_id cookie，登录前可用 DEV_USER_ID 兜底测试。
//   · 优雅降级：未配置 Supabase 或解析不到 userId → 跳过扣费（dev/未登录仍可生成）。
//     真实扣费在「有 user cookie + Supabase 已配置」时才生效。

import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getPool } from "@/lib/pg";
import { InsufficientCreditsError } from "@/lib/credits";
import { chargeEffectiveCredits, refundEffectiveCredits } from "@/lib/enterprise-credits";
import { aiToolCost } from "@/lib/credit-costs";
import { inactiveSessionResponse, resolveRequestSession } from "@/lib/user-session";
import { verifyUid } from "@/lib/session-cookie";

export function isDevAuthBypassEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.DEV_AUTH_BYPASS === "1"
  );
}

export function devUserIdFallback(): string | null {
  return isDevAuthBypassEnabled() ? process.env.DEV_USER_ID || null : null;
}

// 买家身份：engintel_uid（兼容旧的 szyqai_user_id）。这两个 cookie 都经过 HMAC 签名，
// 必须 verifyUid 验签通过才认（否则可被伪造冒用、扣他人算力）；验签失败一律当未登录。
// 登录前可用 DEV_USER_ID 兜底测试。
export function resolveUserId(req: NextRequest): string | null {
  const signed =
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value;
  const verified = verifyUid(signed);
  if (verified) return verified;
  return devUserIdFallback();
}

export interface ChargeHandle {
  /** 是否真的扣了费（false = 降级跳过，refund() 为 no-op）。 */
  charged: boolean;
  /** 实际扣费的用户（降级时为 null）。 */
  userId: string | null;
  /** 失败回滚：把本次扣的算力退回（幂等，重复调用安全；未扣费时 no-op）。 */
  refund: () => Promise<void>;
}

/** 标准 402 响应体（JSON 路由用）。 */
export function insufficientCreditsResponse(balance: number, needed: number): NextResponse {
  return NextResponse.json(
    { error: "insufficient_credits", balance, needed },
    { status: 402 },
  );
}

/** 标准 402 SSE 帧（流式路由在开流前用）。 */
export function insufficientCreditsSSE(balance: number, needed: number, headers: HeadersInit): Response {
  const payload = JSON.stringify({ event: "error", code: "insufficient_credits", message: "算力不足", balance, needed });
  return new Response(`data: ${payload}\n\n`, { status: 402, headers });
}

export class GuardInsufficient extends Error {
  readonly balance: number;
  readonly needed: number;
  constructor(balance: number, needed: number) {
    super("insufficient_credits");
    this.balance = balance;
    this.needed = needed;
  }
}

/**
 * 扣费（生成前调用）。
 * - 未配置 Supabase 或无 userId → 返回 charged:false 的 no-op 句柄（降级）。
 * - 余额不足 → 抛 GuardInsufficient（调用方转 402）。
 * - 成功 → 返回带 refund() 的句柄；失败时调 refund() 退回。
 *
 * @param amount 扣费算力（>0）。amount<=0 直接返回 no-op 句柄（如 crop=0）。
 * @param ref    幂等键；默认生成一个 uuid。退款用 `refund:<ref>` 避免 ledger 唯一冲突。
 */
export async function chargeForGeneration(
  userId: string | null,
  amount: number,
  reason: string,
  ref?: string,
): Promise<ChargeHandle> {
  const noop: ChargeHandle = { charged: false, userId, refund: async () => {} };

  // crop 等 0 成本工具、未登录、未配置 DB → 不扣费。
  if (!amount || amount <= 0) return noop;
  if (!userId) return noop;
  if (!getPool()) return noop;

  const chargeRef = ref || randomUUID();
  let balance: number;
  try {
    balance = (await chargeEffectiveCredits(userId, amount, reason, chargeRef)).balance;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Local dev often runs without the embedded Postgres process. In that case we
    // prefer "tools still work, just skip credits" over every AI route failing
    // with E500 before the real provider call even starts.
    if (process.env.NODE_ENV === "development" && /ECONNREFUSED|connect ECONNREFUSED|Connection terminated/i.test(message)) {
      console.warn(`[credit-guard] DB unavailable in dev, skipping credit charge for ${reason}: ${message}`);
      return noop;
    }
    if (err instanceof InsufficientCreditsError) {
      throw new GuardInsufficient(err.balance, err.needed);
    }
    throw err;
  }
  void balance;

  let refunded = false;
  return {
    charged: true,
    userId,
    refund: async () => {
      if (refunded) return;
      refunded = true;
      await refundEffectiveCredits(userId, amount, `refund:${reason}`, `refund:${chargeRef}`, chargeRef);
    },
  };
}

/**
 * 给 /api/ai-tool/* 这类 JSON 路由用的高阶封装：
 *   1) 解析 userId → 按工具名扣费（crop=0 → no-op）；
 *   2) 余额不足 → 直接返回 402；
 *   3) 跑 work()，抛错则退款（再把错误抛回外层 catch → 500）。
 *
 * 用法：return await runAiToolCharge(req, "cutout", async () => {  ...原逻辑... return NextResponse.json(...) });
 */
export async function runAiToolCharge(
  req: NextRequest,
  tool: string,
  work: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const session = await resolveRequestSession(req);
  if (!session.ok && !isDevAuthBypassEnabled()) return inactiveSessionResponse(session);

  const userId = session.ok && session.kind === "user"
    ? session.userId
    : devUserIdFallback();
  let charge: ChargeHandle;
  try {
    charge = await chargeForGeneration(userId, aiToolCost(tool), `ai-tool:${tool}`);
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
    throw e;
  }
  try {
    const res = await work();
    // 业务层把失败也表达成非 2xx（如 4xx 校验失败）时退款，避免白扣。
    if (res.status >= 400) await charge.refund();
    return res;
  } catch (err) {
    await charge.refund();
    throw err;
  }
}
