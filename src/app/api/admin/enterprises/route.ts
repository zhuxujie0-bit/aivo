import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { provisionCustomEnterprise } from "@/lib/enterprise-accounts";
import { getPool } from "@/lib/pg";

export async function GET(req: NextRequest) {
  const denied = requireAdmin(req); if (denied) return denied;
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "数据库未配置" }, { status: 503 });
  const { rows } = await pool.query(
    `SELECT o.*, u.phone AS owner_phone,
            count(m.id) FILTER (WHERE m.role = 'member' AND m.status = 'active')::int AS active_member_count
       FROM enterprise_organizations o JOIN users u ON u.id = o.owner_user_id
       LEFT JOIN enterprise_members m ON m.organization_id = o.id
      GROUP BY o.id, u.phone ORDER BY o.created_at DESC`,
  );
  return NextResponse.json({ enterprises: rows });
}

export async function POST(req: NextRequest) {
  const denied = requireAdmin(req); if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const input = { ownerUserId: String(body.ownerUserId ?? ""), name: String(body.name ?? "").trim(), sharedCredits: Number(body.sharedCredits), startsAt: String(body.startsAt ?? ""), expiresAt: String(body.expiresAt ?? "") };
  if (!input.ownerUserId || !input.name || !Number.isSafeInteger(input.sharedCredits) || input.sharedCredits < 0 || !Number.isFinite(Date.parse(input.startsAt)) || !Number.isFinite(Date.parse(input.expiresAt)) || Date.parse(input.expiresAt) <= Date.parse(input.startsAt)) {
    return NextResponse.json({ error: "企业开通参数不完整" }, { status: 400 });
  }
  try {
    return NextResponse.json({ enterprise: await provisionCustomEnterprise(input) }, { status: 201 });
  } catch (error) {
    console.error("[admin/enterprises] provision failed:", error);
    return NextResponse.json({ error: "企业账号开通失败" }, { status: 500 });
  }
}
