import { NextRequest, NextResponse } from "next/server";
import { findUserById, updateUserNickname, updateUserAvatar, type UserRecord } from "@/lib/supabase";
import { isValidAvatarUrl } from "@/lib/avatars";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import {
  getReferralCashSummary,
  getUserPayoutProfile,
  saveUserPayoutProfile,
  validatePayoutProfile,
} from "@/lib/referral-withdrawals";
import { getEffectiveCreditBalance } from "@/lib/enterprise-credits";

function maskPhone(phone: string | null): string {
  // WeChat users may not have bound a phone yet → return "" (not "***").
  if (!phone) return "";
  return phone.slice(0, 3) + "****" + phone.slice(7);
}

function isDevelopmentAuthBypassEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "1";
}

function developmentProfileResponse(userId: string) {
  return {
    id: userId,
    phone: "本地测试账号",
    nickname: `本地测试账号 ${userId.slice(0, 8)}`,
    avatarUrl: "",
    bio: "",
    credits: 999999,
    creditSource: "personal",
    createdAt: "2026-01-01T00:00:00.000Z",
    cashPendingFen: 0,
    cashAvailableFen: 0,
    cashTotalFen: 0,
    payoutProfile: null,
  };
}

// Single source of truth for the public profile shape returned by GET and PUT.
async function profileResponse(user: UserRecord) {
  const [cash, payoutProfile, effectiveCredits] = await Promise.all([
    getReferralCashSummary(user.id),
    getUserPayoutProfile(user.id),
    getEffectiveCreditBalance(user.id),
  ]);
  return {
    id: user.id,
    phone: maskPhone(user.phone),
    nickname: user.nickname || "",
    avatarUrl: user.avatar_url || "",
    bio: "",
    credits: effectiveCredits.balance,
    creditSource: effectiveCredits.source,
    createdAt: user.created_at,
    cashPendingFen: cash.cashPendingFen,
    cashAvailableFen: cash.cashAvailableFen,
    cashTotalFen: cash.cashTotalFen,
    payoutProfile,
  };
}

/**
 * GET /api/user/me
 *
 * 返回当前登录用户的信息。
 */
export async function GET(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);

  const user = await findUserById(session.userId);
  if (!user && isDevelopmentAuthBypassEnabled()) {
    return NextResponse.json(developmentProfileResponse(session.userId));
  }
  if (!user) {
    return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  }

  return NextResponse.json(await profileResponse(user));
}

/**
 * PUT /api/user/me — 个人中心编辑（昵称 + 头像）。
 * 自守卫：无 engintel_uid → 401（与 GET 一致，前端据此跳登录）。
 *
 * 头像安全：avatarUrl 只接受预设头像路径或 /api/upload 返回的 fal CDN URL，
 * 任意外链一律拒绝（见 isValidAvatarUrl）。昵称与头像可单独或一并提交。
 */
export async function PUT(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const userId = session.userId;

  let body: {
    nickname?: unknown;
    avatarUrl?: unknown;
    payoutProfile?: {
      payoutMethod?: unknown;
      accountName?: unknown;
      alipayAccount?: unknown;
      bankName?: unknown;
      bankCardNo?: unknown;
    };
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const hasNickname = typeof body.nickname === "string";
  const hasAvatar = typeof body.avatarUrl === "string";
  const hasPayoutProfile = typeof body.payoutProfile === "object" && body.payoutProfile !== null;

  // Validate avatar up-front so an invalid value never reaches the DB.
  let avatarUrl = "";
  if (hasAvatar) {
    avatarUrl = (body.avatarUrl as string).trim();
    if (!isValidAvatarUrl(avatarUrl)) {
      return NextResponse.json({ error: "头像无效" }, { status: 400 });
    }
  }

  if (hasNickname) {
    const nickname = (body.nickname as string).trim();
    if (nickname.length > 50) {
      return NextResponse.json({ error: "昵称不能超过50个字符" }, { status: 400 });
    }
    const updated = await updateUserNickname(userId, nickname);
    if (!updated) {
      return NextResponse.json({ error: "保存失败，请稍后重试" }, { status: 500 });
    }
  }

  if (hasPayoutProfile) {
    const checked = validatePayoutProfile({
      payoutMethod: body.payoutProfile?.payoutMethod === "bank" ? "bank" : "alipay",
      accountName: body.payoutProfile?.accountName as string | undefined,
      alipayAccount: body.payoutProfile?.alipayAccount as string | undefined,
      bankName: body.payoutProfile?.bankName as string | undefined,
      bankCardNo: body.payoutProfile?.bankCardNo as string | undefined,
    });
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }
    const saved = await saveUserPayoutProfile(userId, checked.profile);
    if (!saved) {
      return NextResponse.json({ error: "收款信息保存失败，请稍后重试" }, { status: 500 });
    }
  }

  // Apply the avatar after the nickname so the response reflects both. If only
  // the avatar changed, this is the sole write; if neither field was sent, we
  // fall through and just return the current profile.
  let user: UserRecord | null = null;
  if (hasAvatar) {
    user = await updateUserAvatar(userId, avatarUrl);
    if (!user) {
      return NextResponse.json({ error: "保存失败，请稍后重试" }, { status: 500 });
    }
  } else {
    user = await findUserById(userId);
    if (!user) {
      return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    }
  }

  return NextResponse.json(await profileResponse(user));
}
