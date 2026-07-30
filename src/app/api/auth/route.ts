import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_OPTS, signUid } from "@/lib/session-cookie";
import { setAccessSessionCookies, startAccessSession } from "@/lib/user-session";

const DEVELOPMENT_ADMIN_USERNAME = "admin";
const DEVELOPMENT_ADMIN_PASSWORD = "123456";

function isDevelopmentAuthBypassEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "1";
}

function developmentPasswordLoginResponse(username: string): NextResponse {
  const userId = process.env.DEV_USER_ID;
  if (!userId) {
    return NextResponse.json({ error: "本地测试用户未配置" }, { status: 500 });
  }

  const res = NextResponse.json({ ok: true, developmentBypass: true });
  res.cookies.set("szyqai_auth", "valid", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  res.cookies.set("engintel_uid", signUid(userId), SESSION_COOKIE_OPTS);
  res.cookies.set("engintel_access", "", { expires: new Date(0), path: "/" });
  res.cookies.set("szyqai_user", username, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

async function accessLoginResponse(
  req: NextRequest,
  accountKey: string,
  username?: string,
): Promise<NextResponse> {
  const sessionId = await startAccessSession(accountKey, req);
  if (!sessionId) {
    if (process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "1") {
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "登录状态创建失败，请稍后重试" }, { status: 503 });
  }

  const res = NextResponse.json({ ok: true });
  setAccessSessionCookies(res, accountKey, sessionId);
  if (username) {
    res.cookies.set("szyqai_user", username, {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return res;
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请输入用户名和密码" }, { status: 400 });
  }
  const raw = body as { username?: unknown; password?: unknown };
  const username = typeof raw.username === "string" ? raw.username.trim() : "";
  const password = typeof raw.password === "string" ? raw.password : "";

  if (
    isDevelopmentAuthBypassEnabled() &&
    username === DEVELOPMENT_ADMIN_USERNAME &&
    password === DEVELOPMENT_ADMIN_PASSWORD
  ) {
    return developmentPasswordLoginResponse(username);
  }

  const usersJson = process.env.USERS_JSON;
  if (usersJson) {
    let configured: unknown;
    try {
      configured = JSON.parse(usersJson);
    } catch {
      return NextResponse.json({ error: "服务器配置错误" }, { status: 500 });
    }
    if (
      !Array.isArray(configured) ||
      configured.length === 0 ||
      !configured.every(
        (user) =>
          typeof user === "object" &&
          user !== null &&
          typeof (user as { username?: unknown }).username === "string" &&
          Boolean((user as { username: string }).username.trim()) &&
          typeof (user as { password?: unknown }).password === "string" &&
          Boolean((user as { password: string }).password),
      )
    ) {
      return NextResponse.json({ error: "服务器配置错误" }, { status: 500 });
    }
    if (!username || !password) {
      return NextResponse.json({ error: "请输入用户名和密码" }, { status: 400 });
    }
    const users = configured as { username: string; password: string }[];
    const match = users.find(
      (user) => user.username.trim() === username && user.password === password,
    );
    if (!match) {
      return NextResponse.json({ error: "用户名或密码错误" }, { status: 401 });
    }
    return accessLoginResponse(req, `user:${username}`, username);
  }

  const accessCode = process.env.ACCESS_CODE?.trim();
  if (!accessCode) {
    return NextResponse.json({ error: "服务器登录配置缺失" }, { status: 503 });
  }
  const code = password || username;
  if (!code) {
    return NextResponse.json({ error: "请输入密码" }, { status: 400 });
  }
  if (code !== accessCode) {
    return NextResponse.json({ error: "密码错误" }, { status: 401 });
  }
  return accessLoginResponse(req, "access-code");
}
