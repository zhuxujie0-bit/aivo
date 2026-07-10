import { NextRequest, NextResponse } from "next/server";
import { getEnterpriseContext } from "@/lib/enterprise-accounts";
import { getPool } from "@/lib/pg";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export async function GET(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const context = await getEnterpriseContext(session.userId);
  if (!context) return NextResponse.json({ members: [] });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "企业账号服务暂不可用" }, { status: 503 });
  const params = [context.organizationId];
  const viewerFilter = context.role === "owner" ? "" : " AND m.user_id = $2";
  if (context.role !== "owner") params.push(session.userId);
  const { rows } = await pool.query(
    `SELECT m.id, m.user_id, m.role, m.status, m.joined_at, u.phone, u.nickname,
            COALESCE(sum(CASE WHEN l.delta < 0 THEN -l.delta ELSE 0 END), 0)::bigint AS credits_used
       FROM enterprise_members m JOIN users u ON u.id = m.user_id
       LEFT JOIN enterprise_credit_ledger l ON l.organization_id = m.organization_id AND l.actor_user_id = m.user_id
      WHERE m.organization_id = $1${viewerFilter}
      GROUP BY m.id, u.phone, u.nickname ORDER BY m.role DESC, m.joined_at ASC`,
    params,
  );
  return NextResponse.json({ members: rows });
}
