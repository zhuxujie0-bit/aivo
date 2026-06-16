import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminUser, listUserOrders } from "@/lib/admin-data";
import { listCreditLedger } from "@/lib/credits";

// GET /api/admin/users/[id] — 用户详情 + 算力流水 + 订单。
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const user = await getAdminUser(id);
    if (!user) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    const [ledger, orders] = await Promise.all([
      listCreditLedger(id, 100),
      listUserOrders(id, 50),
    ]);
    return NextResponse.json({ user, ledger, orders });
  } catch (err) {
    console.error("[admin/users/:id] failed:", String(err));
    return NextResponse.json({ error: "用户详情读取失败" }, { status: 500 });
  }
}
