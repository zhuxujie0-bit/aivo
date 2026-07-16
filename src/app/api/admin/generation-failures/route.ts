import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getPool } from "@/lib/pg";

const ALLOWED_CONTEXTS = new Set([
  "viral-image",
  "viral-video",
  "ai-clipping",
  "digital-human",
]);

export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const context = req.nextUrl.searchParams.get("context") || "viral-image";
  if (!ALLOWED_CONTEXTS.has(context)) {
    return NextResponse.json({ error: "不支持的任务类型" }, { status: 400 });
  }

  const requestedLimit = Number(req.nextUrl.searchParams.get("limit")) || 20;
  const limit = Math.min(100, Math.max(1, Math.floor(requestedLimit)));
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "数据库未配置" }, { status: 503 });
  }

  try {
    const [failuresResult, columnsResult] = await Promise.all([
      pool.query(
      `SELECT id, provider, model, context, error, meta, created_at, updated_at
         FROM generated_assets
        WHERE status = 'failed'
          AND context = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [context, limit],
      ),
      pool.query(
        `SELECT column_name
           FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'generated_assets'
          ORDER BY ordinal_position`,
      ),
    ]);
    return NextResponse.json({
      failures: failuresResult.rows,
      columns: columnsResult.rows.map((row) => row.column_name),
    });
  } catch (error) {
    console.error("[admin/generation-failures] query failed:", String(error));
    return NextResponse.json({ error: "失败任务读取失败" }, { status: 500 });
  }
}
