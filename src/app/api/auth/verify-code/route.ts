import { NextRequest, NextResponse } from "next/server";
import {
  findUserByPhone,
  createUser,
  verifySmsCode,
} from "@/lib/supabase";

const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 天

function maskPhone(phone: string): string {
  return phone.slice(0, 3) + "****" + phone.slice(7);
}

/**
 * 设置 auth cookies 并返回用户信息。
 */
function setAuthCookies(res: NextResponse, user: { id: string; phone: string; nickname: string; avatar_url: string }) {
  const masked = maskPhone(user.phone);

  res.cookies.set("szyqai_auth", "valid", {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: AUTH_COOKIE_MAX_AGE,
  });
  res.cookies.set("szyqai_user_id", user.id, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: AUTH_COOKIE_MAX_AGE,
  });
  res.cookies.set("szyqai_user_phone", masked, {
    httpOnly: false, sameSite: "lax", path: "/", maxAge: AUTH_COOKIE_MAX_AGE,
  });
  res.cookies.set("szyqai_user_name", user.nickname || "", {
    httpOnly: false, sameSite: "lax", path: "/", maxAge: AUTH_COOKIE_MAX_AGE,
  });
  res.cookies.set("szyqai_user_avatar", user.avatar_url || "", {
    httpOnly: false, sameSite: "lax", path: "/", maxAge: AUTH_COOKIE_MAX_AGE,
  });
}

/**
 * POST /api/auth/verify-code
 *
 * 验证短信验证码，完成登录/注册。
 */
export async function POST(req: NextRequest) {
  try {
    const { phone, code, agreeTerms } = await req.json();

    // ── 参数校验 ─────────────────────────────────────────
    if (!phone || !code) {
      return NextResponse.json({ error: "请填写手机号和验证码" }, { status: 400 });
    }
    if (!agreeTerms) {
      return NextResponse.json({ error: "请先同意用户协议和隐私政策" }, { status: 400 });
    }

    const trimmedPhone = phone.trim();
    const trimmedCode = code.trim();

    // ── 验证码校验 ───────────────────────────────────────
    const valid = await verifySmsCode(trimmedPhone, trimmedCode);
    if (!valid) {
      return NextResponse.json(
        { error: "验证码错误或已过期，请重新获取" },
        { status: 400 },
      );
    }

    // ── 查用户 / 注册 ────────────────────────────────────
    let user = await findUserByPhone(trimmedPhone);
    const isNewUser = !user;

    if (!user) {
      user = await createUser(trimmedPhone);
      if (!user) {
        return NextResponse.json({ error: "注册失败，请稍后重试" }, { status: 500 });
      }
    }

    // ── 设置 cookies ─────────────────────────────────────
    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        phone: maskPhone(user.phone),
        nickname: user.nickname || "",
        avatarUrl: user.avatar_url || "",
        bio: user.bio || "",
        isNewUser,
      },
    });

    setAuthCookies(res, user);
    return res;
  } catch {
    return NextResponse.json({ error: "请求参数有误" }, { status: 400 });
  }
}
