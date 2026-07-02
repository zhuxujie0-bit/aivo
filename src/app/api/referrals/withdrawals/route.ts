import { NextRequest, NextResponse } from "next/server";
import { verifyUid } from "@/lib/session-cookie";
import { createWithdrawalRequest, MIN_WITHDRAWAL_FEN } from "@/lib/referral-withdrawals";

export const runtime = "nodejs";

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

  let body: {
    amountFen?: unknown;
    payoutMethod?: unknown;
    accountName?: unknown;
    alipayAccount?: unknown;
    bankName?: unknown;
    bankCardNo?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const result = await createWithdrawalRequest({
    userId,
    amountFen: Number(body.amountFen),
    profile: {
      payoutMethod: body.payoutMethod === "bank" ? "bank" : "alipay",
      accountName: body.accountName as string | undefined,
      alipayAccount: body.alipayAccount as string | undefined,
      bankName: body.bankName as string | undefined,
      bankCardNo: body.bankCardNo as string | undefined,
    },
  });

  if (!result.ok) {
    const status =
      /¥100|100/.test(result.error) || /超过/.test(result.error) || /没有可提现余额/.test(result.error)
        ? 400
        : 500;
    return NextResponse.json({ error: result.error, minWithdrawalFen: MIN_WITHDRAWAL_FEN }, { status });
  }

  return NextResponse.json({
    ok: true,
    requestId: result.request.id,
    amountFen: result.request.amount_fen,
    createdAt: result.request.created_at,
    payoutProfile: result.profile,
    minWithdrawalFen: MIN_WITHDRAWAL_FEN,
  });
}
