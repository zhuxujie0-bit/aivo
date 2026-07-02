import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/pg";
import { verifyUid } from "@/lib/session-cookie";

export const runtime = "nodejs";

function getUserId(req: NextRequest): string | null {
  return verifyUid(
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value,
  );
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  const userId = getUserId(req);
  if (!userId) return NextResponse.json({ error: "未登录" }, { status: 401 });

  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "数据库未配置" }, { status: 500 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const payoutMethod = clean(body.payoutMethod);
  const accountName = clean(body.accountName);
  const alipayAccount = clean(body.alipayAccount);
  const bankName = clean(body.bankName);
  const bankCardNo = clean(body.bankCardNo).replace(/\s+/g, "");

  if (payoutMethod !== "alipay" && payoutMethod !== "bank") {
    return NextResponse.json({ error: "请选择提现方式" }, { status: 400 });
  }
  if (!accountName) {
    return NextResponse.json({ error: "请填写收款人姓名" }, { status: 400 });
  }
  if (payoutMethod === "alipay" && !alipayAccount) {
    return NextResponse.json({ error: "请填写支付宝账号" }, { status: 400 });
  }
  if (payoutMethod === "bank" && (!bankName || !bankCardNo)) {
    return NextResponse.json({ error: "请填写银行卡开户行和卡号" }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const commissionRows = await client.query<{ id: string; commission_fen: number }>(
      `SELECT id, commission_fen
         FROM referral_commissions
        WHERE inviter_id = $1
          AND (status = 'available' OR (status = 'pending' AND available_at <= now()))
        ORDER BY created_at ASC
        FOR UPDATE`,
      [userId],
    );
    const ids = commissionRows.rows.map((row) => row.id);
    const amountFen = commissionRows.rows.reduce((sum, row) => sum + Number(row.commission_fen || 0), 0);
    if (amountFen <= 0 || ids.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "当前没有可提现余额" }, { status: 400 });
    }

    const inserted = await client.query<{ id: string; created_at: string }>(
      `INSERT INTO referral_withdrawal_requests
         (user_id, amount_fen, payout_method, account_name, alipay_account, bank_name, bank_card_no, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id, created_at`,
      [
        userId,
        amountFen,
        payoutMethod,
        accountName,
        payoutMethod === "alipay" ? alipayAccount : null,
        payoutMethod === "bank" ? bankName : null,
        payoutMethod === "bank" ? bankCardNo : null,
      ],
    );

    await client.query(
      `UPDATE referral_commissions
          SET status = 'withdrawn', withdrawn_at = now()
        WHERE id = ANY($1::uuid[])`,
      [ids],
    );

    await client.query("COMMIT");
    return NextResponse.json({
      ok: true,
      id: inserted.rows[0]?.id,
      amountFen,
      createdAt: inserted.rows[0]?.created_at,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("[referrals/withdrawals] failed:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "提交提现申请失败，请稍后重试" }, { status: 500 });
  } finally {
    client.release();
  }
}
