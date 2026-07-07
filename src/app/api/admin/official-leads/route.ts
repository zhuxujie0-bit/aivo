import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listOfficialLeads } from "@/lib/admin-data";

// GET /api/admin/official-leads?page=&pageSize=&search=
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { searchParams } = req.nextUrl;
  try {
    const result = await listOfficialLeads({
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 20,
      search: searchParams.get("search") || undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[admin/official-leads] failed:", String(err));
    return NextResponse.json({ error: "线索列表读取失败" }, { status: 500 });
  }
}
