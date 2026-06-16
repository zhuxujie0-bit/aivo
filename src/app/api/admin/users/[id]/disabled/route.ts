import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminUser, setUserDisabled } from "@/lib/admin-data";
import { writeAudit } from "@/lib/admin-audit";

// POST /api/admin/users/[id]/disabled — 封禁 / 解封。
// body: { disabled: boolean }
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
  const { disabled } = (body ?? {}) as { disabled?: unknown };
  if (typeof disabled !== "boolean") {
    return NextResponse.json({ error: "disabled 必须为布尔值" }, { status: 400 });
  }

  const user = await getAdminUser(id);
  if (!user) return NextResponse.json({ error: "用户不存在" }, { status: 404 });

  const updated = await setUserDisabled(id, disabled);
  if (!updated) return NextResponse.json({ error: "操作失败" }, { status: 500 });

  await writeAudit(disabled ? "user-ban" : "user-unban", "user", id, {
    phone: user.phone,
    disabled,
  });

  return NextResponse.json({ ok: true, user: updated });
}
