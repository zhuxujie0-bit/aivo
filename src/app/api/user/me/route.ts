import { NextRequest, NextResponse } from "next/server";
import { findUserById, updateUserNickname } from "@/lib/supabase";

function maskPhone(phone: string | null): string {
  // WeChat users may not have bound a phone yet → return "" (not "***").
  if (!phone) return "";
  return phone.slice(0, 3) + "****" + phone.slice(7);
}

function getUserId(req: NextRequest): string | null {
  return req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value || null;
}

/**
 * GET /api/user/me
 *
 * 返回当前登录用户的信息。
 */
export async function GET(req: NextRequest) {
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const user = await findUserById(userId);
  if (!user) {
    return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  }

  return NextResponse.json({
    id: user.id,
    phone: maskPhone(user.phone),
    nickname: user.nickname || "",
    avatarUrl: "",
    bio: "",
    credits: user.credits,
    createdAt: user.created_at,
  });
}

/**
 * PUT /api/user/me — 个人中心编辑（目前仅昵称可改）。
 * 自守卫：无 engintel_uid → 401（与 GET 一致，前端据此跳登录）。
 */
export async function PUT(req: NextRequest) {
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  let body: { nickname?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const nickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
  if (nickname.length > 50) {
    return NextResponse.json({ error: "昵称不能超过50个字符" }, { status: 400 });
  }

  const user = await updateUserNickname(userId, nickname);
  if (!user) {
    return NextResponse.json({ error: "保存失败，请稍后重试" }, { status: 500 });
  }

  return NextResponse.json({
    id: user.id,
    phone: maskPhone(user.phone),
    nickname: user.nickname || "",
    avatarUrl: "",
    bio: "",
    credits: user.credits,
    createdAt: user.created_at,
  });
}
