import { NextRequest } from "next/server";
import { getOrderByOutTradeNo, creditOrder, fenToYuan } from "@/lib/credits";
import { aliVerifyNotify } from "@/lib/pay-alipay";
import { settleReferralForPaidOrder } from "@/lib/referrals";

export const runtime = "nodejs";

// 支付宝异步回调：PUBLIC（不在 PROTECTED_PREFIXES，支付宝不带 cookie），靠 RSA2 验签保护。
// 必须返回纯文本 "success"（小写、无引号、无 JSON），否则支付宝持续重试（最多约 25h）。
function plain(text: string) {
  return new Response(text, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  try {
    // 1) 读原始表单 body（验签必须用原文字段，不能先解析再重组）
    const raw = await req.text();
    const params: Record<string, string> = {};
    for (const [k, v] of new URLSearchParams(raw)) params[k] = v;

    // 2) 验签（RSA2）。失败直接拒绝。
    if (!aliVerifyNotify(params)) {
      return plain("fail");
    }

    // 3) 校验 app_id 与交易状态
    if (process.env.ALIPAY_APP_ID && params.app_id !== process.env.ALIPAY_APP_ID) {
      return plain("fail");
    }
    const tradeStatus = params.trade_status;
    if (tradeStatus !== "TRADE_SUCCESS" && tradeStatus !== "TRADE_FINISHED") {
      // 非成功事件（如 WAIT_BUYER_PAY / TRADE_CLOSED）：ACK 但不到账
      return plain("success");
    }

    const outTradeNo = params.out_trade_no;
    const tradeNo = params.trade_no;
    if (!outTradeNo || !tradeNo) {
      return plain("success"); // 缺字段，ACK 防重试风暴，人工对账
    }

    const order = await getOrderByOutTradeNo(outTradeNo);
    if (!order) {
      return plain("success"); // 未知订单，ACK，人工对账
    }

    // 4) 金额核对：支付宝 total_amount（元）必须等于订单快照
    if (params.total_amount && params.total_amount !== fenToYuan(order.amount_fen)) {
      // 金额不符：不到账、ACK 防重试，等待人工对账告警
      console.error(
        `[alipay-notify] amount mismatch out_trade_no=${outTradeNo} ` +
          `notify=${params.total_amount} order=${fenToYuan(order.amount_fen)}`,
      );
      return plain("success");
    }

    // 5) 幂等到账（RPC 内行锁 + 唯一约束，并发/重复回调只加一次）。
    //    RPC 再次校验金额（p_amount_fen）；total_amount 转回「分」传入。
    const amountFen = params.total_amount
      ? Math.round(parseFloat(params.total_amount) * 100)
      : order.amount_fen;
    const credited = await creditOrder(outTradeNo, tradeNo, amountFen);
    if (credited.credited) await settleReferralForPaidOrder(outTradeNo);

    return plain("success");
  } catch (err) {
    console.error("[alipay-notify] error:", err);
    // 出错返回非 success → 支付宝会重试（给我们恢复机会）
    return plain("fail");
  }
}
