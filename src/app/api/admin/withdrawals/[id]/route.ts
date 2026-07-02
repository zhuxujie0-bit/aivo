import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getWithdrawalRequest, updateWithdrawalRequestStatus } from "@/lib/referral-withdrawals";
import { writeAudit } from "@/lib/admin-audit";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;

  let body: { status?: unknown; adminNote?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const status = body.status === "rejected" ? "rejected" : body.status === "paid" ? "paid" : null;
  if (!status) {
    return NextResponse.json({ error: "status 必须为 paid 或 rejected" }, { status: 400 });
  }

  const before = await getWithdrawalRequest(id);
  if (!before) {
    return NextResponse.json({ error: "提现申请不存在" }, { status: 404 });
  }

  const result = await updateWithdrawalRequestStatus({
    id,
    status,
    adminNote: typeof body.adminNote === "string" ? body.adminNote : undefined,
  });
  if (!result.ok || !result.request) {
    return NextResponse.json({ error: "提现申请更新失败" }, { status: 500 });
  }

  await writeAudit(status === "paid" ? "withdrawal-paid" : "withdrawal-rejected", "withdrawal", id, {
    userId: before.user_id,
    amountFen: before.amount_fen,
    payoutMethod: before.payout_method,
    status,
  });

  return NextResponse.json({ ok: true, request: result.request });
}
