import { NextRequest, NextResponse } from "next/server";
import { clearUserSessionCookies, endRequestSession } from "@/lib/user-session";

export async function POST(req: NextRequest) {
  const revoked = await endRequestSession(req);
  if (!revoked) {
    return NextResponse.json({ error: "退出登录失败，请稍后重试" }, { status: 503 });
  }
  const res = NextResponse.json({ ok: true });
  clearUserSessionCookies(res);

  const cookieNames = [
    "szyqai_user_phone",
    "szyqai_user_name",
    "szyqai_user_avatar",
    "szyqai_user",
  ];

  for (const name of cookieNames) {
    // httpOnly variant
    res.cookies.set(name, "", { expires: new Date(0), path: "/" });
    // non-httpOnly variant (for client-readable cookies)
    res.cookies.set(name, "", {
      httpOnly: false, sameSite: "lax", path: "/", maxAge: 0,
    });
  }

  return res;
}
