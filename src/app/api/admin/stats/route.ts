import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDashboardStats, getTopConsumers } from "@/lib/admin-data";

// GET /api/admin/stats — 仪表盘统计 + 消费榜。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const [stats, topConsumers] = await Promise.all([
      getDashboardStats(),
      getTopConsumers(10),
    ]);
    return NextResponse.json({ stats, topConsumers });
  } catch (err) {
    console.error("[admin/stats] failed:", String(err));
    return NextResponse.json({ error: "统计读取失败" }, { status: 500 });
  }
}
