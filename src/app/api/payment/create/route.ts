import { NextRequest, NextResponse } from "next/server";
import { createOrder } from "@/lib/orders";

const VALID_PLANS = ["basic", "pro", "enterprise"];
const PLAN_PRICES: Record<string, number> = { basic: 1980, pro: 4980, enterprise: 9980 };

export async function POST(req: NextRequest) {
  try {
    const { planId, amount, method } = await req.json();

    if (!VALID_PLANS.includes(planId)) {
      return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
    }

    // Validate amount matches expected price (prevent tampering)
    const expectedAmount = PLAN_PRICES[planId];
    if (amount !== expectedAmount) {
      return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
    }

    if (!["wechat", "alipay"].includes(method)) {
      return NextResponse.json({ error: "Invalid payment method" }, { status: 400 });
    }

    const order = await createOrder(planId, amount, method);

    return NextResponse.json({
      orderId: order.orderId,
      amount: order.amount,
      method: order.method,
      status: order.status,
      createdAt: order.createdAt,
      // In production: return a real QR code URL from WeChat Pay / Alipay API
      qrCodeUrl: null,
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
