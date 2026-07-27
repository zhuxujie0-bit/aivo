import { NextRequest, NextResponse } from "next/server";
import {
  verifyAdminCredentials,
  createAdminSessionCookie,
  ADMIN_COOKIE,
  ADMIN_SESSION_MAX_AGE,
} from "@/lib/admin-auth";
import { writeAudit } from "@/lib/admin-audit";

// POST /api/admin/auth — 后台登录。校验 ADMIN_PASSWORD（恒定时间），成功设
// httpOnly engintel_admin cookie（12h，prod 下 Secure）。
// PUBLIC：未登录时才会来这里（proxy.ts 对 /api/admin/auth 放行）。
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请输入密码" }, { status: 400 });
  }
  const { username, password } = (body ?? {}) as { username?: unknown; password?: unknown };

  if (!verifyAdminCredentials(username, password)) {
    return NextResponse.json({ error: "用户名或密码错误" }, { status: 401 });
  }

  const sessionCookie = createAdminSessionCookie();
  if (!sessionCookie) {
    return NextResponse.json(
      { error: "后台会话密钥未配置" },
      { status: 503 },
    );
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, sessionCookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE,
  });
  await writeAudit("admin-login", "admin", null, {});
  return res;
}

// DELETE /api/admin/auth — 后台登出，清 cookie。
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
