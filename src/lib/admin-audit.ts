import { getSupabase } from "@/lib/supabase";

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
 * @param detail      任意上下文（金额、原因、改前改后值…）
 */
export async function writeAudit(
  action: string,
  targetType: string | null,
  targetId: string | null,
  detail?: Record<string, unknown>,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from("admin_audit_log").insert({
    action,
    target_type: targetType,
    target_id: targetId,
    detail: detail ?? null,
  });
  if (error) console.error("[admin-audit] insert failed:", error.message);
}

/** 最近的审计记录（倒序）。 */
export async function listAudit(limit = 100): Promise<AdminAuditEntry[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("admin_audit_log")
    .select("id, action, target_type, target_id, detail, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[admin-audit] list failed:", error.message);
    return [];
  }
  return (data as AdminAuditEntry[]) ?? [];
}
