import { NextRequest, NextResponse } from "next/server";
import { markOrderPaid } from "@/lib/orders";

// Called by your payment gateway webhook (WeChat Pay / Alipay notify URL)
// or manually for testing. Protect with WEBHOOK_SECRET in production.
export async function POST(req: NextRequest) {
  try {
    const { orderId, secret } = await req.json();

    // Simple secret check — replace with real webhook signature verification
    if (secret !== process.env.PAYMENT_WEBHOOK_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const order = await markOrderPaid(orderId);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, orderId: order.orderId, status: order.status });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
