import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminUser } from "@/lib/admin-data";
import { refundCredits, chargeCredits, getUserBalance, InsufficientCreditsError } from "@/lib/credits";
import { writeAudit } from "@/lib/admin-audit";

// POST /api/admin/users/[id]/credits — 手动调整算力。
// body: { delta: number, reason?: string }
//   delta > 0 → 充值（refund_credits RPC，+delta 流水）
//   delta < 0 → 扣减（consume_credits RPC，-|delta| 流水，余额不足 402）
// 全部走幂等 RPC + 写审计。
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const { delta, reason } = (body ?? {}) as { delta?: unknown; reason?: unknown };
  const amount = Number(delta);
  if (!Number.isFinite(amount) || amount === 0 || !Number.isInteger(amount)) {
    return NextResponse.json({ error: "调整数量必须为非零整数" }, { status: 400 });
  }

  const user = await getAdminUser(id);
  if (!user) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  const note = typeof reason === "string" && reason.trim() ? reason.trim() : "admin-adjust";
  const ref = `admin-adjust:${randomUUID()}`;
  const balanceBefore = await getUserBalance(id).catch(() => user.credits);

  try {
    let newBalance: number | null;
    if (amount > 0) {
      newBalance = await refundCredits(id, amount, `admin-adjust:${note}`, ref);
      if (newBalance === null) {
        return NextResponse.json({ error: "充值失败，请稍后再试" }, { status: 500 });
      }
    } else {
      newBalance = await chargeCredits(id, -amount, `admin-adjust:${note}`, ref);
    }

    await writeAudit("credit-adjust", "user", id, {
      delta: amount,
      reason: note,
      balanceBefore,
      balanceAfter: newBalance,
      ref,
    });

    return NextResponse.json({ ok: true, balance: newBalance });
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return NextResponse.json(
        { error: "扣减失败：用户余额不足", balance: err.balance, needed: err.needed },
        { status: 402 },
      );
    }
    console.error("[admin/users/:id/credits] failed:", String(err));
    return NextResponse.json({ error: "算力调整失败" }, { status: 500 });
  }
}
