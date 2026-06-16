import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listPlanOrders } from "@/lib/admin-data";

// GET /api/admin/plan-orders — 订阅(plan)订单列表 + 收入汇总。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const orders = await listPlanOrders(200);
    const paidFen = orders
      .filter((o) => o.status === "paid")
      .reduce((s, o) => s + Number(o.amount_fen ?? 0), 0);
    return NextResponse.json({
      orders,
      summary: {
        total: orders.length,
        paid: orders.filter((o) => o.status === "paid").length,
        revenueFen: paidFen,
      },
    });
  } catch (err) {
    console.error("[admin/plan-orders] failed:", String(err));
    return NextResponse.json({ error: "订阅订单读取失败" }, { status: 500 });
  }
}
