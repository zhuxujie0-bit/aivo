import { NextRequest, NextResponse } from "next/server";
import { listPaidPackageTitles } from "@/lib/credits";
import { verifyUid } from "@/lib/session-cookie";
import { safeErrorResponse } from "@/lib/client-error";

export const runtime = "nodejs";

// 当前登录用户「已支付」过的套餐标题列表。前端据此对限购套餐（标准包/专业包）
// 显示「已购买」并禁用按钮。身份同 create 路由：engintel_uid（HMAC 验签），
// 登录前可用 DEV_USER_ID 兜底。未登录返回空列表（不报错，便于匿名浏览）。
function getUserId(req: NextRequest): string | null {
  const verified = verifyUid(
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value,
  );
  if (verified) return verified;
  return process.env.DEV_USER_ID || null;
}

export async function GET(req: NextRequest) {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return NextResponse.json({ purchased: [] });
    }
    const purchased = await listPaidPackageTitles(userId);
    return NextResponse.json({ purchased });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
