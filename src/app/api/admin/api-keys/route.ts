import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listApiKeysMetadata, revokeApiKey } from "@/lib/api-keys";
import { getPool } from "@/lib/pg";
import { writeAudit } from "@/lib/admin-audit";

// 接入方式 (API keys) 管理。
//
// 当前生效的密钥系统是文件存储（src/lib/api-keys.ts，单 "default" 用户，show-once）。
// PG 的 api_keys 表为早期遗留（无代码写入），也一并展示以便后台审查。
//
// GET /api/admin/api-keys — 列出全部密钥元数据（永不暴露 hash / 原文）。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const fileKeys = await listApiKeysMetadata();

    // 遗留 PG 表（如有），合并展示。读失败不阻断（文件密钥仍可展示）。
    let dbKeys: { userId: string; prefix: string | null; last4: string | null; createdAt: string | null }[] = [];
    const pool = getPool();
    if (pool) {
      try {
        const { rows } = await pool.query(
          `SELECT user_id, prefix, last4, created_at FROM api_keys ORDER BY created_at DESC`,
        );
        dbKeys = (rows as { user_id: string; prefix: string | null; last4: string | null; created_at: Date | string | null }[]).map((r) => ({
          userId: r.user_id,
          prefix: r.prefix,
          last4: r.last4,
          // created_at 是 timestamptz → pg 给 Date 对象；统一成 ISO 字符串（与旧形状一致）。
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : (r.created_at ?? null),
        }));
      } catch (err) {
        console.error("[admin/api-keys] legacy PG read failed:", (err as Error).message);
      }
    }

    return NextResponse.json({
      keys: fileKeys.map((k) => ({ ...k, source: "file" })),
      legacyKeys: dbKeys.map((k) => ({ ...k, source: "db", exists: true })),
    });
  } catch (err) {
    console.error("[admin/api-keys] GET failed:", String(err));
    return NextResponse.json({ error: "密钥读取失败" }, { status: 500 });
  }
}

// DELETE /api/admin/api-keys?userId=&source= — 吊销一个密钥。
//   source=file（默认）→ 文件存储；source=db → 遗留 PG 表。
export async function DELETE(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { searchParams } = req.nextUrl;
  const userId = searchParams.get("userId");
  const source = searchParams.get("source") || "file";
  if (!userId) return NextResponse.json({ error: "缺少 userId" }, { status: 400 });

  try {
    let revoked = false;
    if (source === "db") {
      const pool = getPool();
      if (pool) {
        try {
          const res = await pool.query(`DELETE FROM api_keys WHERE user_id = $1`, [userId]);
          // 删到 ≥1 行才算吊销成功（与 Supabase 无错=成功的语义对齐，但更精确）。
          revoked = (res.rowCount ?? 0) > 0;
        } catch (err) {
          console.error("[admin/api-keys] legacy PG delete failed:", (err as Error).message);
          revoked = false;
        }
      }
    } else {
      revoked = await revokeApiKey(userId);
    }
    if (!revoked) return NextResponse.json({ error: "密钥不存在或吊销失败" }, { status: 404 });

    await writeAudit("api-key-revoke", "api-key", userId, { source });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/api-keys] DELETE failed:", String(err));
    return NextResponse.json({ error: "吊销失败" }, { status: 500 });
  }
}
