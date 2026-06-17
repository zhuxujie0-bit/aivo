import { NextRequest, NextResponse } from "next/server";
import { hashCode, compareHashes } from "@/lib/otp";
import {
  getLatestUnexpiredSmsCode,
  incrementSmsAttempts,
  deleteSmsCode,
  findOrCreateUser,
} from "@/lib/supabase";
import { signUid, SESSION_COOKIE_OPTS } from "@/lib/session-cookie";

// POST /api/sms/verify — verify an OTP, find-or-create the user, establish session.
// Contract: .team/contracts/sms-accounts.md · .team/contracts/signed-session.md
// Auth: PUBLIC. On success sets the SAME szyqai_auth cookie /api/auth sets,
// plus an httpOnly, HMAC-SIGNED engintel_uid cookie identifying the user.

const PHONE_RE = /^1[3-9]\d{9}$/;
const CODE_RE = /^\d{6}$/;
const MAX_ATTEMPTS = 5;
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days — mirrors /api/auth

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请输入手机号和验证码" }, { status: 400 });
  }

  const { phone, code } = body as { phone?: unknown; code?: unknown };
  if (
    typeof phone !== "string" ||
    !PHONE_RE.test(phone) ||
    typeof code !== "string" ||
    !CODE_RE.test(code)
  ) {
    return NextResponse.json({ error: "请输入手机号和验证码" }, { status: 400 });
  }

  const row = await getLatestUnexpiredSmsCode(phone);
  if (!row || row.attempts >= MAX_ATTEMPTS) {
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }

  if (!compareHashes(row.code_hash, hashCode(phone, code))) {
    await incrementSmsAttempts(row.id, row.attempts);
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }

  // Code is correct → find-or-create the user.
  const user = await findOrCreateUser(phone);
  if (!user) {
    return NextResponse.json({ error: "登录失败，请稍后再试" }, { status: 500 });
  }

  // 后台封禁的账号不可登录（不发会话 cookie）。
  if (user.disabled) {
    return NextResponse.json({ error: "该账号已被禁用，请联系客服" }, { status: 403 });
  }

  // Invalidate the used code (best-effort).
  await deleteSmsCode(row.id);

  const res = NextResponse.json({
    ok: true,
    user: {
      phone: user.phone,
      credits: user.credits,
      createdAt: user.created_at,
      nickname: user.nickname,
    },
  });

  // Same gate cookie as /api/auth so proxy.ts accepts the session identically.
  res.cookies.set("szyqai_auth", "valid", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  // Identifies the user. HMAC-SIGNED so it can't be forged; server-read only.
  res.cookies.set("engintel_uid", signUid(user.id), SESSION_COOKIE_OPTS);

  return res;
}
