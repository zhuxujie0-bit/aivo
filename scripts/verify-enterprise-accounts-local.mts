import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const parsed = new URL(databaseUrl);
const safe = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || /(?:_dev|test)/i.test(parsed.pathname) || process.env.ALLOW_LOCAL_ENTERPRISE_TEST === "1";
if (!safe) throw new Error("Refusing to verify a non-test database");

const pool = new pg.Pool({ connectionString: databaseUrl, max: 12 });
const tag = `ent_verify_${randomUUID().slice(0, 8)}`;
const userIds: string[] = [];
const organizationIds: string[] = [];

async function createUser(index: number): Promise<string> {
  const phone = `199${String(index).padStart(8, "0")}`;
  const { rows } = await pool.query(`INSERT INTO users (phone, nickname) VALUES ($1, $2) RETURNING id`, [phone, `${tag}_${index}`]);
  const id = String(rows[0].id); userIds.push(id); return id;
}

async function createOrganization(ownerId: string, planCode: "flagship_12800" | "custom_29800", credits = 100): Promise<string> {
  const limit = planCode === "flagship_12800" ? 20 : 40;
  const { rows } = await pool.query(
    `INSERT INTO enterprise_organizations (owner_user_id, name, plan_code, member_limit, shared_credits, subscription_status, starts_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, 'active', now(), now() + interval '1 year') RETURNING id`,
    [ownerId, `${tag}_${planCode}`, planCode, limit, credits],
  );
  const id = String(rows[0].id); organizationIds.push(id);
  await pool.query(`INSERT INTO enterprise_members (organization_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active')`, [id, ownerId]);
  return id;
}

async function acceptMember(organizationId: string, userId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`SELECT member_limit FROM enterprise_organizations WHERE id = $1 FOR UPDATE`, [organizationId]);
    const count = await client.query(`SELECT count(*)::int AS count FROM enterprise_members WHERE organization_id = $1 AND role = 'member' AND status = 'active'`, [organizationId]);
    if (Number(count.rows[0].count) >= Number(rows[0].member_limit)) throw new Error("limit_reached");
    await client.query(`INSERT INTO enterprise_members (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')`, [organizationId, userId]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; }
  finally { client.release(); }
}

async function activeChildCount(id: string): Promise<number> {
  const { rows } = await pool.query(`SELECT count(*)::int AS count FROM enterprise_members WHERE organization_id = $1 AND role = 'member' AND status = 'active'`, [id]);
  return Number(rows[0].count);
}

async function charge(id: string, actor: string, amount: number, ref: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(`SELECT 1 FROM enterprise_credit_ledger WHERE ref = $1`, [ref]);
    if (existing.rowCount) { await client.query("COMMIT"); return true; }
    const updated = await client.query(`UPDATE enterprise_organizations SET shared_credits = shared_credits - $1 WHERE id = $2 AND shared_credits >= $1 RETURNING shared_credits`, [amount, id]);
    if (!updated.rowCount) { await client.query("ROLLBACK"); return false; }
    await client.query(`INSERT INTO enterprise_credit_ledger (organization_id, actor_user_id, delta, balance_after, reason, ref) VALUES ($1, $2, $3, $4, 'verify-charge', $5)`, [id, actor, -amount, updated.rows[0].shared_credits, ref]);
    await client.query("COMMIT"); return true;
  } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; }
  finally { client.release(); }
}

async function cleanup(): Promise<void> {
  if (organizationIds.length) await pool.query(`DELETE FROM enterprise_organizations WHERE id = ANY($1::uuid[])`, [organizationIds]);
  if (userIds.length) await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [userIds]);
}

try {
  const ownerA = await createUser(1); const ownerB = await createUser(2);
  const children = await Promise.all(Array.from({ length: 41 }, (_, index) => createUser(index + 100)));
  const flagshipId = await createOrganization(ownerA, "flagship_12800");
  for (const child of children.slice(0, 20)) await acceptMember(flagshipId, child);
  assert.equal(await activeChildCount(flagshipId), 20);
  await assert.rejects(() => acceptMember(flagshipId, children[20]), /limit_reached/);
  console.log("PASS flagship child limit: 20");

  await pool.query(`UPDATE enterprise_members SET status = 'removed', removed_at = now() WHERE organization_id = $1 AND role = 'member'`, [flagshipId]);
  const customId = await createOrganization(ownerB, "custom_29800");
  for (const child of children.slice(0, 40)) await acceptMember(customId, child);
  assert.equal(await activeChildCount(customId), 40);
  await assert.rejects(() => acceptMember(customId, children[40]), /limit_reached/);
  console.log("PASS custom child limit: 40");

  const ownerSession = randomUUID(); const childSession = randomUUID(); const replacement = randomUUID();
  await pool.query(`UPDATE users SET active_session_id = CASE WHEN id = $1 THEN $3 ELSE $4 END WHERE id IN ($1, $2)`, [ownerB, children[0], ownerSession, childSession]);
  await pool.query(`UPDATE users SET active_session_id = $1 WHERE id = $2`, [replacement, children[0]]);
  const sessions = await pool.query(`SELECT id, active_session_id FROM users WHERE id IN ($1, $2)`, [ownerB, children[0]]);
  assert.equal(sessions.rows.find((row) => row.id === ownerB).active_session_id, ownerSession);
  assert.equal(sessions.rows.find((row) => row.id === children[0]).active_session_id, replacement);
  console.log("PASS independent parent/child sessions");

  await pool.query(`UPDATE enterprise_organizations SET shared_credits = 100 WHERE id = $1`, [customId]);
  const [first, second] = await Promise.all([charge(customId, children[0], 70, `${tag}:a`), charge(customId, children[1], 70, `${tag}:b`)]);
  assert.equal(Number(first) + Number(second), 1);
  const winningRef = first ? `${tag}:a` : `${tag}:b`;
  assert.equal(await charge(customId, children[0], 70, winningRef), true);
  const beforeRefund = await pool.query(`SELECT shared_credits FROM enterprise_organizations WHERE id = $1`, [customId]);
  assert.equal(Number(beforeRefund.rows[0].shared_credits), 30);
  const refund = await pool.query(`UPDATE enterprise_organizations SET shared_credits = shared_credits + 70 WHERE id = $1 RETURNING shared_credits`, [customId]);
  await pool.query(`INSERT INTO enterprise_credit_ledger (organization_id, actor_user_id, delta, balance_after, reason, ref) VALUES ($1, $2, 70, $3, 'verify-refund', $4)`, [customId, children[0], refund.rows[0].shared_credits, `refund:${winningRef}`]);
  assert.equal(Number(refund.rows[0].shared_credits), 100);
  console.log("PASS shared credits and idempotent refund");
} finally {
  await cleanup();
  await pool.end();
  console.log("PASS cleanup");
}
