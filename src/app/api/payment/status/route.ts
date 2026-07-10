import { NextRequest, NextResponse } from "next/server";
import {
  getOrderById,
  markOrderExpired,
  creditOrder,
  getUserBalance,
  listPendingOrders,
} from "@/lib/credits";
import { aliQuery, isPayMock } from "@/lib/pay-alipay";
import { wxQuery } from "@/lib/pay-wechat";
import { settleReferralForPaidOrder } from "@/lib/referrals";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import { devUserIdFallback } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";

export const runtime = "nodejs";

// 买家身份：engintel_uid（兼容旧的 szyqai_user_id），均经 HMAC 签名，必须验签通过才认
// （否则可伪造他人身份查单/到账）；登录前可用 DEV_USER_ID 兜底测试。
export async function GET(req: NextRequest) {
  try {
    const orderId = req.nextUrl.searchParams.get("orderId");
    const session = await resolveActiveUserSession(req);
    const fallbackUserId = devUserIdFallback();
    if (!session.ok && !fallbackUserId) return inactiveSessionResponse(session);
    const userId = session.ok ? session.userId : fallbackUserId;
    if (!userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    // ── MOCK：被轮询的订单创建 ~2s 后走真实到账 RPC（保留旧行为）──
    if (isPayMock() && orderId) {
      const order = await getOrderById(orderId);
      if (order && order.user_id === userId && order.status === "pending") {
        const ageMs = Date.now() - new Date(order.created_at).getTime();
        if (ageMs >= 2000) {
          const res = await creditOrder(order.out_trade_no, `MOCK-${order.out_trade_no}`, order.amount_fen);
          if (res.credited) await settleReferralForPaidOrder(order.out_trade_no);
          return NextResponse.json({ status: "paid", balance: res.balance });
        }
      }
    }

    // ── 真实：主动扫单兜底 ──
    // 关键修复：不再死盯前端传的那一个 orderId（用户可能开多个订单、实付的不一定是它，
    // 而且回调在本地收不到）。改为扫描该用户近期所有 pending 订单，问支付宝逐个查单，
    // 把已支付的都幂等入账 —— 无论前端轮询的是哪个 orderId。
    let creditedAny = false;
    if (!isPayMock()) {
      const pending = await listPendingOrders(userId);
      for (const o of pending) {
        if (new Date(o.expires_at).getTime() < Date.now()) {
          await markOrderExpired(o.id);
          continue;
        }
        try {
          // 按订单渠道查单：微信 wxQuery / 支付宝 aliQuery，状态口径已统一成 TRADE_SUCCESS。
          const q = o.provider === "wechat"
            ? await wxQuery(o.out_trade_no)
            : await aliQuery(o.out_trade_no);
          if ((q.tradeStatus === "TRADE_SUCCESS" || q.tradeStatus === "TRADE_FINISHED") && q.tradeNo) {
            // 金额核对在 credit_order RPC 内做（p_amount_fen 必须等于订单快照）。
            const res = await creditOrder(o.out_trade_no, q.tradeNo, o.amount_fen);
            if (res.credited) await settleReferralForPaidOrder(o.out_trade_no);
            creditedAny = true;
          }
        } catch {
          // 单笔查单失败（网络/代理抖动）不影响其它订单，下次轮询再试。
        }
      }
    }

    // ── 给前端的状态：被轮询订单已支付，或本轮扫到任意订单入账 → paid ──
    const balance = await getUserBalance(userId).catch(() => 0);
    const shown = orderId ? await getOrderById(orderId) : null;
    const ownsShown = shown && shown.user_id === userId;

    let status: "paid" | "pending" | "expired" | "failed" = "pending";
    if (ownsShown && shown.status === "paid") status = "paid";
    else if (creditedAny) status = "paid";
    else if (ownsShown && (shown.status === "expired" || shown.status === "failed")) {
      status = shown.status;
    }

    return NextResponse.json({ status, balance });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
