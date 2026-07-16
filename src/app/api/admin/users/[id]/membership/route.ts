import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminUser, setUserMembership } from "@/lib/admin-data";
import { writeAudit } from "@/lib/admin-audit";

// POST /api/admin/users/[id]/membership — 手动设置会员 / 非会员。
// body: { isMember: boolean }
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const { isMember } = (body ?? {}) as { isMember?: unknown };
  if (typeof isMember !== "boolean") {
    return NextResponse.json({ error: "isMember 必须为布尔值" }, { status: 400 });
  }

  const user = await getAdminUser(id);
  if (!user) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  const updated = await setUserMembership(id, isMember);
  if (!updated) return NextResponse.json({ error: "会员状态更新失败，请先运行数据库迁移" }, { status: 500 });

  await writeAudit("user-membership-update", "user", id, {
    phone: user.phone,
    from: user.isMember,
    to: isMember,
  });

  return NextResponse.json({ ok: true, user: updated });
}
