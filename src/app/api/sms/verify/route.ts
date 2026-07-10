import { NextRequest, NextResponse } from "next/server";
import { hashCode, compareHashes } from "@/lib/otp";
import {
  getLatestUnexpiredSmsCode,
  incrementSmsAttempts,
  deleteSmsCode,
  findOrCreateUser,
  findUserById,
} from "@/lib/supabase";
import { decodeReferralCode, recordReferral } from "@/lib/referrals";
import { setUserSessionCookies, startUserSession } from "@/lib/user-session";
import { acceptEnterpriseInvite } from "@/lib/enterprise-accounts";

// POST /api/sms/verify — verify an OTP, find-or-create the user, establish session.
// Contract: .team/contracts/sms-accounts.md · .team/contracts/signed-session.md
// Auth: PUBLIC. On success sets the SAME szyqai_auth cookie /api/auth sets,
// plus an httpOnly, HMAC-SIGNED engintel_uid cookie identifying the user.
//
// 邀请好友：body 可带 inviteCode（LoginModal 选填字段）。仅当本次是【真正新注册】时，
// 解析码 → 定位 inviter → 记 referral。奖励在好友购买个人版套餐并支付成功后结算。
// 全程 fail-soft：邀请奖励的任何失败都不影响登录本身。

const PHONE_RE = /^1[3-9]\d{9}$/;
const CODE_RE = /^\d{6}$/;
const MAX_ATTEMPTS = 5;
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请输入手机号和验证码" }, { status: 400 });
  }

  const { phone, code, inviteCode } = body as {
    phone?: unknown;
    code?: unknown;
    inviteCode?: unknown;
  };
  if (
    typeof phone !== "string" ||
    !PHONE_RE.test(phone) ||
    typeof code !== "string" ||
    !CODE_RE.test(code)
  ) {
    return NextResponse.json({ error: "请输入手机号和验证码" }, { status: 400 });
  }
  // 邀请码选填：非字符串 / 空 → 视为无邀请码。
  const rawInviteCode =
    typeof inviteCode === "string" && inviteCode.trim() ? inviteCode.trim() : null;

  const row = await getLatestUnexpiredSmsCode(phone);
  if (!row || row.attempts >= MAX_ATTEMPTS) {
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }

  if (!compareHashes(row.code_hash, hashCode(phone, code))) {
    await incrementSmsAttempts(row.id, row.attempts);
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }

  // Code is correct → find-or-create the user. isNew=true 仅当本次真正 INSERT 了新行。
  const { user, isNew } = await findOrCreateUser(phone);
  if (!user) {
    return NextResponse.json({ error: "登录失败，请稍后再试" }, { status: 500 });
  }

  // 后台封禁的账号不可登录（不发会话 cookie）。
  if (user.disabled) {
    return NextResponse.json({ error: "该账号已被禁用，请联系客服" }, { status: 403 });
  }

  // Invalidate the used code (best-effort).
  await deleteSmsCode(row.id);

  // ── 邀请绑定（仅真正新注册 + 带了邀请码时）──────────────────────────────────
  // 防滥用：①只在 isNew（首次注册）时绑定；②码必须解析为一个【存在】的 inviter；
  // ③不能自邀；④referrals.UNIQUE(invitee_id) 防重复。任何一步失败都不抛、不阻断登录。
  let credits = user.credits;
  if (isNew && rawInviteCode) {
    try {
      const inviterId = decodeReferralCode(rawInviteCode);
      if (inviterId && inviterId !== user.id) {
        const inviter = await findUserById(inviterId);
        if (inviter) {
          await recordReferral(inviter.id, user.id);
        }
      }
    } catch (err) {
      console.error("[sms/verify] referral bind failed (non-fatal):", (err as Error).message);
    }
  }

  const enterpriseInvite = await acceptEnterpriseInvite(user.id, phone);
  if (!enterpriseInvite.ok && enterpriseInvite.reason === "unavailable") {
    return NextResponse.json({ error: "企业邀请绑定失败，请稍后重试" }, { status: 503 });
  }

  const sessionId = await startUserSession(user.id, req);
  if (!sessionId) {
    return NextResponse.json({ error: "登录状态创建失败，请稍后重试" }, { status: 503 });
  }

  const res = NextResponse.json({
    ok: true,
    user: {
      phone: user.phone,
      credits,
      createdAt: user.created_at,
      nickname: user.nickname,
    },
  });

  setUserSessionCookies(res, user.id, sessionId);

  return res;
}
