import { getPool } from "@/lib/pg";
import { enterprisePlanPolicy, type EnterprisePlanCode } from "@/lib/enterprise-policy";

export interface EnterpriseContext {
  organizationId: string;
  ownerUserId: string;
  name: string;
  role: "owner" | "member";
  planCode: EnterprisePlanCode;
  memberLimit: 20 | 40;
  sharedCredits: number;
  subscriptionStatus: "pending" | "active" | "expired" | "suspended";
  startsAt: string;
  expiresAt: string;
}

export type InviteResult =
  | { ok: true; inviteId: string; existing: boolean }
  | { ok: false; reason: "invalid_phone" | "forbidden" | "limit_reached" | "already_member" | "unavailable" };
export type AcceptInviteResult =
  | { ok: true; organizationId: string }
  | { ok: false; reason: "not_found" | "limit_reached" | "already_member" | "unavailable" };

const CONTEXT_SELECT = `
  SELECT o.id AS organization_id, o.owner_user_id, o.name, m.role,
         o.plan_code, o.member_limit, o.shared_credits,
         o.subscription_status, o.starts_at, o.expires_at
    FROM enterprise_members m
    JOIN enterprise_organizations o ON o.id = m.organization_id
   WHERE m.user_id = $1 AND m.status = 'active'`;

function mapContext(row: Record<string, unknown> | undefined): EnterpriseContext | null {
  if (!row) return null;
  return {
    organizationId: String(row.organization_id), ownerUserId: String(row.owner_user_id),
    name: String(row.name), role: row.role as "owner" | "member",
    planCode: row.plan_code as EnterprisePlanCode,
    memberLimit: Number(row.member_limit) as 20 | 40,
    sharedCredits: Number(row.shared_credits),
    subscriptionStatus: row.subscription_status as EnterpriseContext["subscriptionStatus"],
    startsAt: new Date(String(row.starts_at)).toISOString(),
    expiresAt: new Date(String(row.expires_at)).toISOString(),
  };
}

export async function getEnterpriseContext(userId: string): Promise<EnterpriseContext | null> {
  const pool = getPool();
  if (!pool) return null;
  const { rows } = await pool.query(CONTEXT_SELECT, [userId]);
  return mapContext(rows[0] as Record<string, unknown> | undefined);
}

export async function inviteEnterpriseMember(ownerId: string, rawPhone: string): Promise<InviteResult> {
  const phone = rawPhone.replace(/\D/g, "");
  if (!/^1[3-9]\d{9}$/.test(phone)) return { ok: false, reason: "invalid_phone" };
  const pool = getPool();
  if (!pool) return { ok: false, reason: "unavailable" };
  try {
    const owner = await getEnterpriseContext(ownerId);
    if (!owner || owner.role !== "owner" || owner.subscriptionStatus !== "active" || new Date(owner.expiresAt) <= new Date()) {
      return { ok: false, reason: "forbidden" };
    }
    const { rows: countRows } = await pool.query(
      `SELECT count(*)::int AS count FROM enterprise_members
        WHERE organization_id = $1 AND role = 'member' AND status = 'active'`,
      [owner.organizationId],
    );
    if (Number(countRows[0]?.count) >= owner.memberLimit) return { ok: false, reason: "limit_reached" };
    const { rows: memberRows } = await pool.query(
      `SELECT 1 FROM users u JOIN enterprise_members m ON m.user_id = u.id
        WHERE u.phone = $1 AND m.status = 'active' LIMIT 1`, [phone],
    );
    if (memberRows.length) return { ok: false, reason: "already_member" };
    const { rows } = await pool.query(
      `INSERT INTO enterprise_invites (organization_id, phone, invited_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (organization_id, phone) WHERE status = 'pending'
       DO UPDATE SET expires_at = GREATEST(enterprise_invites.expires_at, now() + interval '7 days')
       RETURNING id, (created_at < now() - interval '1 second') AS existing`,
      [owner.organizationId, phone, ownerId],
    );
    return { ok: true, inviteId: String(rows[0].id), existing: Boolean(rows[0].existing) };
  } catch (error) {
    console.error("[enterprise] invite failed:", error);
    return { ok: false, reason: "unavailable" };
  }
}

export async function acceptEnterpriseInvite(userId: string, rawPhone: string): Promise<AcceptInviteResult> {
  const phone = rawPhone.replace(/\D/g, "");
  const pool = getPool();
  if (!pool) return { ok: false, reason: "unavailable" };
  const client = await pool.connect().catch(() => null);
  if (!client) return { ok: false, reason: "unavailable" };
  let open = false;
  try {
    await client.query("BEGIN"); open = true;
    const { rows: invites } = await client.query(
      `SELECT * FROM enterprise_invites
        WHERE phone = $1 AND status = 'pending' AND expires_at > now()
        ORDER BY created_at ASC LIMIT 1 FOR UPDATE`, [phone],
    );
    const invite = invites[0];
    if (!invite) { await client.query("ROLLBACK"); open = false; return { ok: false, reason: "not_found" }; }
    const { rows: orgRows } = await client.query(
      `SELECT * FROM enterprise_organizations
        WHERE id = $1 AND subscription_status = 'active' AND expires_at > now() FOR UPDATE`,
      [invite.organization_id],
    );
    const org = orgRows[0];
    if (!org) { await client.query("ROLLBACK"); open = false; return { ok: false, reason: "not_found" }; }
    const existing = await client.query(
      `SELECT organization_id FROM enterprise_members WHERE user_id = $1 AND status = 'active'`, [userId],
    );
    if (existing.rows.length) { await client.query("ROLLBACK"); open = false; return { ok: false, reason: "already_member" }; }
    const count = await client.query(
      `SELECT count(*)::int AS count FROM enterprise_members
        WHERE organization_id = $1 AND role = 'member' AND status = 'active'`, [org.id],
    );
    if (Number(count.rows[0].count) >= Number(org.member_limit)) {
      await client.query("ROLLBACK"); open = false; return { ok: false, reason: "limit_reached" };
    }
    await client.query(
      `INSERT INTO enterprise_members (organization_id, user_id, role, status)
       VALUES ($1, $2, 'member', 'active')
       ON CONFLICT (organization_id, user_id) DO UPDATE
         SET status = 'active', role = 'member', removed_at = NULL, joined_at = now()`,
      [org.id, userId],
    );
    await client.query(
      `UPDATE enterprise_invites SET status = 'accepted', accepted_user_id = $1, accepted_at = now()
        WHERE id = $2`, [userId, invite.id],
    );
    await client.query("COMMIT"); open = false;
    return { ok: true, organizationId: String(org.id) };
  } catch (error) {
    if (open) await client.query("ROLLBACK").catch(() => undefined);
    console.error("[enterprise] accept invite failed:", error);
    return { ok: false, reason: "unavailable" };
  } finally { client.release(); }
}

export async function removeEnterpriseMember(ownerId: string, memberId: string): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  const owner = await getEnterpriseContext(ownerId);
  if (!owner || owner.role !== "owner") return false;
  const result = await pool.query(
    `UPDATE enterprise_members SET status = 'removed', removed_at = now()
      WHERE id = $1 AND organization_id = $2 AND role = 'member' AND status = 'active'`,
    [memberId, owner.organizationId],
  );
  return result.rowCount === 1;
}

export interface ProvisionEnterpriseInput {
  ownerUserId: string; name: string; sharedCredits: number; startsAt: string; expiresAt: string;
}
export async function provisionCustomEnterprise(input: ProvisionEnterpriseInput): Promise<EnterpriseContext> {
  const pool = getPool();
  if (!pool) throw new Error("database_unavailable");
  const policy = enterprisePlanPolicy("custom_29800");
  const { rows } = await pool.query(
    `INSERT INTO enterprise_organizations
       (owner_user_id, name, plan_code, member_limit, shared_credits, subscription_status, starts_at, expires_at)
     VALUES ($1, $2, 'custom_29800', $3, $4, 'active', $5, $6)
     ON CONFLICT (owner_user_id) DO UPDATE SET
       name = EXCLUDED.name, plan_code = 'custom_29800', member_limit = 40,
       shared_credits = EXCLUDED.shared_credits, subscription_status = 'active',
       starts_at = EXCLUDED.starts_at, expires_at = EXCLUDED.expires_at, updated_at = now()
     RETURNING id`,
    [input.ownerUserId, input.name.trim(), policy.memberLimit, Math.floor(input.sharedCredits), input.startsAt, input.expiresAt],
  );
  await pool.query(
    `INSERT INTO enterprise_members (organization_id, user_id, role, status)
     VALUES ($1, $2, 'owner', 'active')
     ON CONFLICT (organization_id, user_id) DO UPDATE SET role = 'owner', status = 'active', removed_at = NULL`,
    [rows[0].id, input.ownerUserId],
  );
  const context = await getEnterpriseContext(input.ownerUserId);
  if (!context) throw new Error("enterprise_provision_failed");
  return context;
}
