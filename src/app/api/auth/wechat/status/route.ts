import { NextRequest, NextResponse } from "next/server";
import {
  getLoginScene,
  consumeScene,
  findUserById,
  findUserByOpenid,
} from "@/lib/supabase";
import { signUid, SESSION_COOKIE_OPTS } from "@/lib/session-cookie";

export const runtime = "nodejs";

// GET /api/auth/wechat/status?scene=login_... — poll a login scene.
// On `authorized`, sets the SAME two cookies as /api/sms/verify (the browser's
// own poll request is what receives Set-Cookie; the WeChat callback is cookie-less).
// Contract: .team/contracts/wechat-oa-login.md
// Auth: PUBLIC.

const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days — mirrors /api/sms/verify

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

  // Single-use: mark consumed so a leaked scene/QR can't re-auth.
  await consumeScene(scene);

  // 后台封禁的账号不可登录（不发会话 cookie）。
  if (user.disabled) {
    return NextResponse.json({ status: "disabled", error: "该账号已被禁用，请联系客服" }, { status: 403 });
  }

  const res = NextResponse.json({
    status: "authorized",
    isNewUser: Boolean(row.is_new_user),
    needBindPhone: !user.phone,
  });

  res.cookies.set("szyqai_auth", "valid", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  // HMAC-SIGNED identity cookie — cannot be forged; server-read only.
  res.cookies.set("engintel_uid", signUid(user.id), SESSION_COOKIE_OPTS);

  return res;
}
