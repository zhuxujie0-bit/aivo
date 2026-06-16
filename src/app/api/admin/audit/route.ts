import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listAudit } from "@/lib/admin-audit";

// GET /api/admin/audit — 最近的后台审计记录。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const limit = Number(req.nextUrl.searchParams.get("limit")) || 100;
  try {
    const entries = await listAudit(Math.min(500, Math.max(1, limit)));
    return NextResponse.json({ entries });
  } catch (err) {
    console.error("[admin/audit] failed:", String(err));
    return NextResponse.json({ error: "审计读取失败" }, { status: 500 });
  }
}
