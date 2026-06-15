import { NextRequest, NextResponse } from "next/server";
import {
  getPackage,
  createOrder,
  setOrderQrContent,
  markOrderFailed,
  genOutTradeNo,
  fenToYuan,
} from "@/lib/credits";
import { aliPrecreate, isPayMock } from "@/lib/pay-alipay";

export const runtime = "nodejs";

// 买家身份：优先 engintel_uid（main 短信登录设的 user id cookie），
// 兼容旧的 szyqai_user_id；登录前可用 DEV_USER_ID 兜底测试。
function getUserId(req: NextRequest): string | null {
  const cookieUser =
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value;
  if (cookieUser) return cookieUser;
  return process.env.DEV_USER_ID || null;
}

export async function POST(req: NextRequest) {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const packageId = body?.packageId;
    if (!packageId || typeof packageId !== "string") {
      return NextResponse.json({ error: "packageId required" }, { status: 400 });
    }

    // 金额/算力以库为准，绝不信任前端
    const pkg = await getPackage(packageId);
    if (!pkg) {
      return NextResponse.json({ error: "package not found" }, { status: 404 });
    }

    const outTradeNo = genOutTradeNo();
    const order = await createOrder(userId, pkg, outTradeNo);

    // 渠道下单 → 拿二维码内容串
    let qrContent: string;
    if (isPayMock()) {
      qrContent = `mock://alipay/${outTradeNo}`;
    } else {
      try {
        qrContent = await aliPrecreate(outTradeNo, fenToYuan(pkg.price_fen), pkg.title);
      } catch (err) {
        await markOrderFailed(order.id);
        return NextResponse.json({ error: String(err) }, { status: 502 });
      }
    }

    await setOrderQrContent(order.id, qrContent);

    return NextResponse.json({
      ok: true,
      orderId: order.id,
      outTradeNo: order.out_trade_no,
      qrContent,
      amountFen: order.amount_fen,
      credits: order.credits,
      expiresAt: order.expires_at,
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
