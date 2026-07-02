import { NextRequest, NextResponse } from "next/server";
import { listCreditLedger } from "@/lib/credits";
import { verifyUid } from "@/lib/session-cookie";
import { getPool } from "@/lib/pg";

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
  const creditEntries = (await listCreditLedger(userId, 100)).map((entry) => ({
    ...entry,
    kind: "credit" as const,
  }));

  const pool = getPool();
  let cashEntries: Array<Record<string, unknown>> = [];
  if (pool) {
    try {
      const [commissions, withdrawals] = await Promise.all([
        pool.query(
          `SELECT id, commission_fen, status, available_at, created_at
             FROM referral_commissions
            WHERE inviter_id = $1
            ORDER BY created_at DESC
            LIMIT 100`,
          [userId],
        ),
        pool.query(
          `SELECT id, amount_fen, payout_method, status, created_at
             FROM referral_withdrawal_requests
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT 100`,
          [userId],
        ).catch(() => ({ rows: [] })),
      ]);

      cashEntries = [
        ...commissions.rows.map((row) => ({
          id: `cash-commission:${String((row as { id?: unknown }).id ?? "")}`,
          kind: "cash",
          direction: "income",
          reason:
            (row as { status?: string; available_at?: string | null }).status === "withdrawn"
              ? "referral-cash-reviewing"
              : (row as { status?: string; available_at?: string | null }).status === "pending" &&
                  new Date(String((row as { available_at?: string | null }).available_at ?? "")).getTime() > Date.now()
                ? "referral-cash-pending"
                : "referral-cash-available",
          amount_fen: Number((row as { commission_fen?: unknown }).commission_fen ?? 0),
          status: (row as { status?: string }).status ?? "available",
          created_at: String((row as { created_at?: unknown }).created_at ?? ""),
        })),
        ...withdrawals.rows.map((row) => ({
          id: `cash-withdrawal:${String((row as { id?: unknown }).id ?? "")}`,
          kind: "cash",
          direction: "expense",
          reason: "withdrawal-request",
          amount_fen: -(Number((row as { amount_fen?: unknown }).amount_fen ?? 0)),
          status: (row as { status?: string }).status ?? "pending",
          payout_method: (row as { payout_method?: string }).payout_method ?? "alipay",
          created_at: String((row as { created_at?: unknown }).created_at ?? ""),
        })),
      ];
    } catch (err) {
      console.error("[credits/ledger] cash ledger failed:", err instanceof Error ? err.message : String(err));
    }
  }

  const entries = [...creditEntries, ...cashEntries]
    .sort((a, b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime())
    .slice(0, 100);
  return NextResponse.json({ entries });
}
