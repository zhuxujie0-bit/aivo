import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getTimeseries } from "@/lib/admin-data";

// GET /api/admin/stats/timeseries?range=30d — 仪表盘图表时序聚合。
// range 接受 7d / 30d / 90d（或纯数字），其它值夹取到 1..365。
// 聚合全部在 SQL（admin_timeseries RPC）内完成；RPC 未就绪时退回等价 JS 兜底。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const raw = req.nextUrl.searchParams.get("range") ?? "30d";
  const days = parseInt(raw, 10);
  const range = Number.isFinite(days) ? days : 30;

  try {
    const data = await getTimeseries(range);
    return NextResponse.json(data);
  } catch (err) {
    console.error("[admin/stats/timeseries] failed:", String(err));
    return NextResponse.json({ error: "图表数据读取失败" }, { status: 500 });
  }
}
