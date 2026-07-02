import { NextRequest, NextResponse } from "next/server";
import { getOrderByOutTradeNo, creditOrder } from "@/lib/credits";
import { settleReferralForPaidOrder } from "@/lib/referrals";
import { safeErrorResponse } from "@/lib/client-error";

export const runtime = "nodejs";

// DEV-ONLY 手动到账 / 对账兜底 —— 不是真实的支付宝回调（那是 /api/payment/notify/alipay）。
// 用 PAYMENT_WEBHOOK_SECRET 保护；调同一个幂等 credit_order RPC，所以重复调用不会重复加算力。
export async function POST(req: NextRequest) {
  try {
    const { outTradeNo, secret } = await req.json().catch(() => ({}));

    if (!process.env.PAYMENT_WEBHOOK_SECRET || secret !== process.env.PAYMENT_WEBHOOK_SECRET) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    if (!outTradeNo || typeof outTradeNo !== "string") {
      return NextResponse.json({ error: "outTradeNo required" }, { status: 400 });
    }

    const order = await getOrderByOutTradeNo(outTradeNo);
    if (!order) {
      return NextResponse.json({ error: "order not found" }, { status: 404 });
    }

    const res = await creditOrder(outTradeNo, `MANUAL-${outTradeNo}`, order.amount_fen);
    if (res.credited) await settleReferralForPaidOrder(outTradeNo);
    return NextResponse.json({ ok: true, credited: res.credited, balance: res.balance });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
