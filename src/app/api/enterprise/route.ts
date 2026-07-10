import { NextRequest, NextResponse } from "next/server";
import { getEnterpriseContext } from "@/lib/enterprise-accounts";
import { getPool } from "@/lib/pg";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export async function GET(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const context = await getEnterpriseContext(session.userId);
  if (!context) return NextResponse.json({ enterprise: null });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "企业账号服务暂不可用" }, { status: 503 });
  const { rows } = await pool.query(
    `SELECT count(*)::int AS count FROM enterprise_members
      WHERE organization_id = $1 AND role = 'member' AND status = 'active'`,
    [context.organizationId],
  );
  return NextResponse.json({ enterprise: { ...context, activeMemberCount: Number(rows[0]?.count ?? 0) } });
}
