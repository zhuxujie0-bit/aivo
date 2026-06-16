import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listLedger } from "@/lib/admin-data";

// GET /api/admin/ledger?page=&pageSize=&userId=&reason=&since=&until=
// 全局算力流水，支持过滤 + 分页。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { searchParams } = req.nextUrl;
  try {
    const result = await listLedger({
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 50,
      userId: searchParams.get("userId") || undefined,
      reason: searchParams.get("reason") || undefined,
      since: searchParams.get("since") || undefined,
      until: searchParams.get("until") || undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[admin/ledger] failed:", String(err));
    return NextResponse.json({ error: "流水读取失败" }, { status: 500 });
  }
}
