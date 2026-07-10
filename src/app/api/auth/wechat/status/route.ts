import { NextRequest, NextResponse } from "next/server";
import {
  getLoginScene,
  findUserById,
  findUserByOpenid,
} from "@/lib/supabase";
import {
  claimLoginSceneAndStartUserSession,
  setUserSessionCookies,
} from "@/lib/user-session";

export const runtime = "nodejs";

// GET /api/auth/wechat/status?scene=login_... — poll a login scene.
// On `authorized`, sets the SAME two cookies as /api/sms/verify (the browser's
// own poll request is what receives Set-Cookie; the WeChat callback is cookie-less).
// Contract: .team/contracts/wechat-oa-login.md
// Auth: PUBLIC.

export async function GET(req: NextRequest) {
  const scene = req.nextUrl.searchParams.get("scene");
  if (!scene) {
    return NextResponse.json({ status: "expired" });
  }

  const row = await getLoginScene(scene);
  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ status: "expired" });
  }

  // Already consumed (single-use) → treat as expired.
  if (row.status === "consumed") {
    return NextResponse.json({ status: "expired" });
  }

  if (row.status !== "authorized") {
    return NextResponse.json({ status: "pending" });
  }

  // Authorized → load the user (prefer the bound user_id, fall back to openid).
  const user = row.user_id
    ? await findUserById(row.user_id)
    : row.openid
      ? await findUserByOpenid(row.openid)
      : null;

  if (!user) {
    // Authorized but the user vanished — surface as expired rather than 500.
    return NextResponse.json({ status: "expired" });
  }

  // 后台封禁的账号不可登录（不发会话 cookie）。
  if (user.disabled) {
    return NextResponse.json({ status: "disabled", error: "该账号已被禁用，请联系客服" }, { status: 403 });
  }

  const claimed = await claimLoginSceneAndStartUserSession(user.id, scene, req);
  if (!claimed.ok && claimed.reason === "consumed") {
    return NextResponse.json({ status: "expired" });
  }
  if (!claimed.ok) {
    return NextResponse.json({ status: "error", error: "登录状态创建失败，请稍后重试" }, { status: 503 });
  }

  const res = NextResponse.json({
    status: "authorized",
    isNewUser: Boolean(row.is_new_user),
    needBindPhone: !user.phone,
  });

  setUserSessionCookies(res, user.id, claimed.sessionId);

  return res;
}
