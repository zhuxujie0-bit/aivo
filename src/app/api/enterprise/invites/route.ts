import { NextRequest, NextResponse } from "next/server";
import { getEnterpriseContext, inviteEnterpriseMember } from "@/lib/enterprise-accounts";
import { getPool } from "@/lib/pg";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

const STATUS_BY_REASON = { invalid_phone: 400, forbidden: 403, limit_reached: 409, already_member: 409, unavailable: 503 } as const;

export async function GET(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const context = await getEnterpriseContext(session.userId);
  if (!context || context.role !== "owner") return NextResponse.json({ error: "仅主账号可查看邀请" }, { status: 403 });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "企业账号服务暂不可用" }, { status: 503 });
  const { rows } = await pool.query(
    `SELECT id, phone, status, expires_at, created_at FROM enterprise_invites
      WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [context.organizationId],
  );
  return NextResponse.json({ invites: rows });
}

export async function POST(req: NextRequest) {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  const body = await req.json().catch(() => ({}));
  const result = await inviteEnterpriseMember(session.userId, String(body.phone ?? ""));
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: STATUS_BY_REASON[result.reason] });
  return NextResponse.json(result, { status: result.existing ? 200 : 201 });
}
