import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { writeAudit } from "@/lib/admin-audit";
import { listApiKeysMetadata, revokeApiKey } from "@/lib/api-keys";
import { getPool } from "@/lib/pg";

type PublicKeyRow = {
  id: string;
  principal_id: string | null;
  prefix: string | null;
  last4: string | null;
  created_at: Date | string | null;
};

type LegacyDbKeyRow = {
  user_id: string;
  prefix: string | null;
  last4: string | null;
  created_at: Date | string | null;
};

function iso(value: Date | string | null): string | null {
  if (value instanceof Date) return value.toISOString();
  return value ?? null;
}

// GET /api/admin/api-keys - metadata only; hashes and raw keys are never returned.
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  try {
    const pool = getPool();
    if (!pool) {
      return NextResponse.json(
        { error: "公共 API 密钥数据库未配置" },
        { status: 503 },
      );
    }

    const [publicResult, fileKeys] = await Promise.all([
      pool.query<PublicKeyRow>(
        `SELECT k.id, c.principal_id, k.prefix, k.last4, k.created_at
           FROM public_api_keys k
           INNER JOIN api_clients c ON c.id = k.client_id
          WHERE k.revoked_at IS NULL
            AND c.revoked_at IS NULL
          ORDER BY k.created_at DESC`,
      ),
      listApiKeysMetadata(),
    ]);

    let legacyDbKeys: LegacyDbKeyRow[] = [];
    try {
      const { rows } = await pool.query<LegacyDbKeyRow>(
        `SELECT user_id, prefix, last4, created_at
           FROM api_keys
          ORDER BY created_at DESC`,
      );
      legacyDbKeys = rows;
    } catch (error) {
      console.warn(
        "[admin/api-keys] legacy api_keys table unavailable:",
        error instanceof Error ? error.message : String(error),
      );
    }

    return NextResponse.json({
      keys: publicResult.rows.map((row) => ({
        id: row.id,
        userId: row.principal_id ?? "未绑定用户",
        prefix: row.prefix,
        last4: row.last4,
        createdAt: iso(row.created_at),
        source: "public",
      })),
      legacyKeys: [
        ...fileKeys.map((key) => ({ ...key, source: "file" })),
        ...legacyDbKeys.map((row) => ({
          userId: row.user_id,
          prefix: row.prefix,
          last4: row.last4,
          createdAt: iso(row.created_at),
          source: "db",
        })),
      ],
    });
  } catch (error) {
    console.error("[admin/api-keys] GET failed:", String(error));
    return NextResponse.json({ error: "密钥读取失败" }, { status: 500 });
  }
}

// DELETE /api/admin/api-keys?source=public&keyId=...
export async function DELETE(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const source = req.nextUrl.searchParams.get("source") ?? "public";
  const keyId = req.nextUrl.searchParams.get("keyId");
  const userId = req.nextUrl.searchParams.get("userId");

  try {
    let revoked = false;
    let auditTarget = keyId ?? userId ?? "unknown";

    if (source === "public") {
      if (!keyId) {
        return NextResponse.json({ error: "缺少 keyId" }, { status: 400 });
      }
      const pool = getPool();
      if (!pool) {
        return NextResponse.json(
          { error: "公共 API 密钥数据库未配置" },
          { status: 503 },
        );
      }
      const result = await pool.query(
        `UPDATE public_api_keys
            SET revoked_at = now()
          WHERE id = $1
            AND revoked_at IS NULL`,
        [keyId],
      );
      revoked = (result.rowCount ?? 0) > 0;
    } else if (source === "db") {
      if (!userId) {
        return NextResponse.json({ error: "缺少 userId" }, { status: 400 });
      }
      const pool = getPool();
      if (pool) {
        const result = await pool.query(
          `DELETE FROM api_keys WHERE user_id = $1`,
          [userId],
        );
        revoked = (result.rowCount ?? 0) > 0;
      }
    } else if (source === "file") {
      if (!userId) {
        return NextResponse.json({ error: "缺少 userId" }, { status: 400 });
      }
      revoked = await revokeApiKey(userId);
    } else {
      return NextResponse.json({ error: "未知密钥来源" }, { status: 400 });
    }

    if (!revoked) {
      return NextResponse.json(
        { error: "密钥不存在或已被吊销" },
        { status: 404 },
      );
    }
    await writeAudit("api-key-revoke", "api-key", auditTarget, { source });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin/api-keys] DELETE failed:", String(error));
    return NextResponse.json({ error: "吊销失败" }, { status: 500 });
  }
}
