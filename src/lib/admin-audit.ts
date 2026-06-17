import { getPool } from "@/lib/pg";

// ── 后台审计日志 ─────────────────────────────────────────────────────────────
//
// 每一次后台「写」操作都必须落一条审计。尽力而为：写失败只记日志、不阻断
// 业务（已发生的算力变更等不应因审计失败被回滚）。

export interface AdminAuditEntry {
  id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

/**
 * 记一条后台审计。
 * @param action      动作名，如 "credit-adjust" / "user-ban" / "model-update"
 * @param targetType  实体类型，如 "user" / "model" / "package" / "api-key"
 * @param targetId    实体 id
 * @param detail      任意上下文（金额、原因、改前改后值…）—— 落 JSONB 列
 */
export async function writeAudit(
  action: string,
  targetType: string | null,
  targetId: string | null,
  detail?: Record<string, unknown>,
): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    // detail 是 JSONB 列；显式 JSON.stringify 后用 $4::jsonb 入库（null 透传）。
    await pool.query(
      `INSERT INTO admin_audit_log (action, target_type, target_id, detail)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [action, targetType, targetId, detail != null ? JSON.stringify(detail) : null],
    );
  } catch (err) {
    console.error("[admin-audit] insert failed:", (err as Error).message);
  }
}

/** 最近的审计记录（倒序）。 */
export async function listAudit(limit = 100): Promise<AdminAuditEntry[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    // pg 把 jsonb 列直接解析成 JS 对象，detail 无需再 JSON.parse。
    const { rows } = await pool.query(
      `SELECT id, action, target_type, target_id, detail, created_at
       FROM admin_audit_log ORDER BY created_at DESC LIMIT $1`,
      [limit],
    );
    return (rows as AdminAuditEntry[]) ?? [];
  } catch (err) {
    console.error("[admin-audit] list failed:", (err as Error).message);
    return [];
  }
}
