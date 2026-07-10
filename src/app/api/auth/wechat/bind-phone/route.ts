import { NextRequest, NextResponse } from "next/server";
import { hashCode, compareHashes } from "@/lib/otp";
import {
  findUserById,
  findUserByPhone,
  attachPhoneToUser,
  attachOpenidToUser,
  deleteUser,
  getLatestUnexpiredSmsCode,
  incrementSmsAttempts,
  deleteSmsCode,
  type UserRecord,
} from "@/lib/supabase";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
  setUserSessionCookies,
  startUserSession,
} from "@/lib/user-session";
import { acceptEnterpriseInvite } from "@/lib/enterprise-accounts";

export const runtime = "nodejs";

// POST /api/auth/wechat/bind-phone — first-login phone binding for a WeChat user.
// Auth: the HMAC-SIGNED engintel_uid cookie (this path is PUBLIC at the proxy, so
// it self-validates the session via verifyUid).
// Contract: .team/contracts/wechat-oa-login.md · .team/contracts/signed-session.md

const PHONE_RE = /^1[3-9]\d{9}$/;
const CODE_RE = /^\d{6}$/;
const MAX_ATTEMPTS = 5;
function userPayload(u: UserRecord) {
  return {
    id: u.id,
    phone: u.phone,
    credits: u.credits,
    nickname: u.nickname,
    createdAt: u.created_at,
  };
}

export async function POST(req: NextRequest) {
  // ── Auth: the in-progress WeChat user via the SIGNED engintel_uid cookie ──
  // A stale/forged session here would let an attacker bind a phone to a victim.
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);

  const current = await findUserById(session.userId);
  if (!current) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (current.phone) {
    return NextResponse.json({ error: "该账号已绑定手机号" }, { status: 409 });
  }

  // ── Validate body ──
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

  // ── Verify the SMS code (mirrors /api/sms/verify) ──
  const row = await getLatestUnexpiredSmsCode(phone);
  if (!row || row.attempts >= MAX_ATTEMPTS) {
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }
  if (!compareHashes(row.code_hash, hashCode(phone, code))) {
    await incrementSmsAttempts(row.id, row.attempts);
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }
  await deleteSmsCode(row.id); // best-effort invalidate

  // ── Merge rules (§5; openid is primary identity) ──
  const phoneOwner = await findUserByPhone(phone);
  let finalUser: UserRecord | null;

  if (!phoneOwner || phoneOwner.id === current.id) {
    // Phone is free → attach to the current WeChat user.
    finalUser = await attachPhoneToUser(current.id, phone);
  } else if (!phoneOwner.openid) {
    // Phone belongs to a legacy (openid-less) account → merge.
    // Keep the OLDER account; attach this WeChat openid (+unionid) to it and
    // delete the phone-less WeChat stub (current).
    const keepOlder =
      new Date(phoneOwner.created_at).getTime() <=
      new Date(current.created_at).getTime();

    if (keepOlder) {
      // Keep the legacy account: attach this openid (+unionid) to it and
      // delete the phone-less WeChat stub. The legacy row already holds the phone.
      finalUser = await attachOpenidToUser(
        phoneOwner.id,
        current.openid ?? "",
        current.unionid ?? null,
        current.id, // delete the stub
      );
    } else {
      // current (WeChat row) is older — delete the legacy phone row FIRST to
      // free the unique phone, then attach the phone to the current account.
      await deleteUser(phoneOwner.id);
      finalUser = await attachPhoneToUser(current.id, phone);
    }
  } else {
    // Phone belongs to a DIFFERENT account that already has an openid → reject.
    return NextResponse.json(
      { error: "该手机号已绑定其他微信账号" },
      { status: 409 },
    );
  }

  if (!finalUser) {
    return NextResponse.json({ error: "绑定失败，请稍后再试" }, { status: 500 });
  }

  const enterpriseInvite = await acceptEnterpriseInvite(finalUser.id, phone);
  if (!enterpriseInvite.ok && enterpriseInvite.reason === "unavailable") {
    return NextResponse.json({ error: "企业邀请绑定失败，请稍后重试" }, { status: 503 });
  }

  const sessionId = await startUserSession(finalUser.id, req);
  if (!sessionId) {
    return NextResponse.json({ error: "登录状态创建失败，请稍后重试" }, { status: 503 });
  }

  const res = NextResponse.json({ ok: true, user: userPayload(finalUser) });
  setUserSessionCookies(res, finalUser.id, sessionId);
  return res;
}
