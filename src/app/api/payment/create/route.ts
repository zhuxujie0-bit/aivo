import { NextRequest, NextResponse } from "next/server";
import {
  getPackage,
  createOrder,
  setOrderQrContent,
  markOrderFailed,
  genOutTradeNo,
  fenToYuan,
  BUY_ONCE_PACK_TITLES,
  hasPaidOrderForPackage,
} from "@/lib/credits";
import { aliPrecreate, isPayMock } from "@/lib/pay-alipay";
import { wxNativeCreate } from "@/lib/pay-wechat";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import { devUserIdFallback } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";

export const runtime = "nodejs";

// 买家身份：engintel_uid（兼容旧的 szyqai_user_id），均经 HMAC 签名，必须验签通过才认
// （否则可伪造他人身份充值/记账）；登录前可用 DEV_USER_ID 兜底测试。
export async function POST(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    const fallbackUserId = devUserIdFallback();
    if (!session.ok && !fallbackUserId) return inactiveSessionResponse(session);
    const userId = session.ok ? session.userId : fallbackUserId;
    if (!userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const packageId = body?.packageId;
    if (!packageId || typeof packageId !== "string") {
      return NextResponse.json({ error: "packageId required" }, { status: 400 });
    }

    // 支付渠道：alipay（默认，当面付）| wechat（Native 扫码）
    const provider: "alipay" | "wechat" = body?.provider === "wechat" ? "wechat" : "alipay";

    // 金额/算力以库为准，绝不信任前端
    const pkg = await getPackage(packageId);
    if (!pkg) {
      return NextResponse.json({ error: "package not found" }, { status: 404 });
    }
    if (pkg.enterprise_plan_code === "custom_29800") {
      return NextResponse.json({ error: "contact_required" }, { status: 409 });
    }

    // 限购校验：标准包/专业包每位用户仅可购买一次（已支付过则拒绝再次下单）。
    if (BUY_ONCE_PACK_TITLES.has(pkg.title) && (await hasPaidOrderForPackage(userId, pkg.id))) {
      return NextResponse.json({ error: "该套餐每位用户仅可购买一次" }, { status: 409 });
    }

    const outTradeNo = genOutTradeNo();
    const order = await createOrder(userId, pkg, outTradeNo, provider);

    // 渠道下单 → 拿二维码内容串（支付宝 qr_code / 微信 code_url，前端统一渲染成二维码）
    let qrContent: string;
    if (isPayMock()) {
      qrContent = `mock://${provider}/${outTradeNo}`;
    } else {
      try {
        qrContent =
          provider === "wechat"
            ? await wxNativeCreate(outTradeNo, pkg.price_fen, pkg.title)
            : await aliPrecreate(outTradeNo, fenToYuan(pkg.price_fen), pkg.title);
      } catch (err) {
        await markOrderFailed(order.id);
        return safeErrorResponse(err, { status: 502 });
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
    return safeErrorResponse(err);
  }
}
