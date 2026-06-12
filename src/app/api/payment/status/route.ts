import { NextRequest, NextResponse } from "next/server";
import {
  getOrderById,
  markOrderExpired,
  creditOrder,
  getUserBalance,
} from "@/lib/credits";
import { aliQuery, isPayMock } from "@/lib/pay-alipay";

export const runtime = "nodejs";

function getUserId(req: NextRequest): string | null {
  const cookieUser = req.cookies.get("szyqai_user_id")?.value;
  if (cookieUser) return cookieUser;
  return process.env.DEV_USER_ID || null;
}

export async function GET(req: NextRequest) {
  try {
    const orderId = req.nextUrl.searchParams.get("orderId");
    if (!orderId) {
      return NextResponse.json({ error: "orderId required" }, { status: 400 });
    }

    const userId = getUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const order = await getOrderById(orderId);
    // 越权防护：不存在或不属于当前用户都返回 404（不泄露存在性）
    if (!order || order.user_id !== userId) {
      return NextResponse.json({ error: "order not found" }, { status: 404 });
    }

    // 已到账：直接返回余额
    if (order.status === "paid") {
      const balance = await getUserBalance(userId);
      return NextResponse.json({ status: "paid", balance });
    }

    // 终态（failed/expired）直接返回
    if (order.status !== "pending") {
      return NextResponse.json({ status: order.status, balance: null });
    }

    // pending：先看是否过期
    if (new Date(order.expires_at).getTime() < Date.now()) {
      await markOrderExpired(order.id);
      return NextResponse.json({ status: "expired", balance: null });
    }

    // ── MOCK：订单创建 ~2s 后（第二次轮询）走真实到账 RPC ──
    if (isPayMock()) {
      const ageMs = Date.now() - new Date(order.created_at).getTime();
      if (ageMs >= 2000) {
        const res = await creditOrder(order.out_trade_no, `MOCK-${order.out_trade_no}`, order.amount_fen);
        return NextResponse.json({ status: "paid", balance: res.balance });
      }
      return NextResponse.json({ status: "pending", balance: null });
    }

    // ── 真实：主动查单兜底（回调丢失时仍能到账）──
    const q = await aliQuery(order.out_trade_no);
    if ((q.tradeStatus === "TRADE_SUCCESS" || q.tradeStatus === "TRADE_FINISHED") && q.tradeNo) {
      const res = await creditOrder(order.out_trade_no, q.tradeNo, order.amount_fen);
      return NextResponse.json({ status: "paid", balance: res.balance });
    }

    return NextResponse.json({ status: "pending", balance: null });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
