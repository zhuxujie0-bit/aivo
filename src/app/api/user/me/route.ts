import { NextRequest, NextResponse } from "next/server";
import { findUserById } from "@/lib/supabase";

function maskPhone(phone: string): string {
  return phone.slice(0, 3) + "****" + phone.slice(7);
}

/**
 * GET /api/user/me
 *
 * 返回当前登录用户的信息。
 */
export async function GET(req: NextRequest) {
  const userId =
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value;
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
