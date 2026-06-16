import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listUsers } from "@/lib/admin-data";

// GET /api/admin/users?page=&pageSize=&search= — 分页 + 搜索用户列表。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { searchParams } = req.nextUrl;
  try {
    const result = await listUsers({
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 20,
      search: searchParams.get("search") || undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[admin/users] failed:", String(err));
    return NextResponse.json({ error: "用户列表读取失败" }, { status: 500 });
  }
}
