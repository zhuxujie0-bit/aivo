import { getPool } from "@/lib/pg";
import {
  chargeCredits,
  refundCredits,
  getUserBalance,
  listCreditLedger,
  InsufficientCreditsError,
  type LedgerEntry,
} from "@/lib/credits";

export interface EffectiveCreditBalance {
  source: "enterprise" | "personal";
  organizationId: string | null;
  balance: number;
}

async function activeOrganization(userId: string): Promise<{ id: string; balance: number } | null> {
  const pool = getPool();
  if (!pool) return null;
  const { rows } = await pool.query(
    `SELECT o.id, o.shared_credits
       FROM enterprise_members m JOIN enterprise_organizations o ON o.id = m.organization_id
      WHERE m.user_id = $1 AND m.status = 'active'
        AND o.subscription_status = 'active' AND o.expires_at > now()
      LIMIT 1`, [userId],
  );
  return rows[0] ? { id: String(rows[0].id), balance: Number(rows[0].shared_credits) } : null;
}

export async function getEffectiveCreditBalance(userId: string): Promise<EffectiveCreditBalance> {
  const organization = await activeOrganization(userId);
  if (organization) return { source: "enterprise", organizationId: organization.id, balance: organization.balance };
  return { source: "personal", organizationId: null, balance: await getUserBalance(userId) };
}

export async function chargeCreditsFromSource(
  userId: string,
  amount: number,
  reason: string,
  ref: string,
  source: EffectiveCreditBalance["source"],
  organizationId: string | null,
): Promise<number> {
  if (source === "personal") {
    return chargeCredits(userId, amount, reason, ref);
  }
  if (!organizationId) throw new Error("enterprise_credit_source_missing");

  const pool = getPool();
  if (!pool) throw new Error("database_unavailable");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const findPrior = () => client.query(
      `SELECT organization_id, actor_user_id, delta, balance_after
         FROM enterprise_credit_ledger
        WHERE ref = $1
        LIMIT 1`,
      [ref],
    );
    const prior = await findPrior();
    if (prior.rows[0]) {
      if (
        String(prior.rows[0].organization_id) !== organizationId
        || String(prior.rows[0].actor_user_id) !== userId
        || Number(prior.rows[0].delta) !== -amount
      ) {
        throw new Error("enterprise_credit_ref_source_mismatch");
      }
      await client.query("COMMIT");
      return Number(prior.rows[0].balance_after);
    }
    const locked = await client.query(
      `SELECT shared_credits
         FROM enterprise_organizations
        WHERE id = $1
          AND subscription_status = 'active'
          AND expires_at > now()
        FOR UPDATE`,
      [organizationId],
    );
    const committedWhileWaiting = await findPrior();
    if (committedWhileWaiting.rows[0]) {
      if (
        String(committedWhileWaiting.rows[0].organization_id) !== organizationId
        || String(committedWhileWaiting.rows[0].actor_user_id) !== userId
        || Number(committedWhileWaiting.rows[0].delta) !== -amount
      ) {
        throw new Error("enterprise_credit_ref_source_mismatch");
      }
      await client.query("COMMIT");
      return Number(committedWhileWaiting.rows[0].balance_after);
    }
    const balance = Number(locked.rows[0]?.shared_credits ?? -1);
    if (balance < amount) {
      throw new InsufficientCreditsError(Math.max(0, balance), amount);
    }
    const next = balance - amount;
    await client.query(
      `UPDATE enterprise_organizations
          SET shared_credits = $1, updated_at = now()
        WHERE id = $2`,
      [next, organizationId],
    );
    await client.query(
      `INSERT INTO enterprise_credit_ledger
         (organization_id, actor_user_id, delta, balance_after, reason, ref)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [organizationId, userId, -amount, next, reason, ref],
    );
    await client.query("COMMIT");
    return next;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function refundCreditsToSource(
  userId: string,
  amount: number,
  reason: string,
  refundRef: string,
  chargeRef: string,
  source: EffectiveCreditBalance["source"],
  organizationId: string | null,
): Promise<number | null> {
  if (source === "personal") {
    const pool = getPool();
    if (!pool) return null;
    const original = await pool.query(
      `SELECT user_id, delta
         FROM credit_ledger
        WHERE ref = $1
        LIMIT 1`,
      [chargeRef],
    );
    if (
      !original.rows[0]
      || String(original.rows[0].user_id) !== userId
      || Number(original.rows[0].delta) !== -amount
    ) {
      return null;
    }
    return refundCredits(userId, amount, reason, refundRef);
  }
  if (!organizationId) return null;

  const pool = getPool();
  if (!pool) return null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const original = await client.query(
      `SELECT organization_id
         FROM enterprise_credit_ledger
        WHERE ref = $1 AND delta < 0
        LIMIT 1`,
      [chargeRef],
    );
    if (
      !original.rows[0]
      || String(original.rows[0].organization_id) !== organizationId
    ) {
      await client.query("ROLLBACK");
      return null;
    }
    const findPrior = () => client.query(
      `SELECT organization_id, actor_user_id, delta, balance_after
         FROM enterprise_credit_ledger
        WHERE ref = $1
        LIMIT 1`,
      [refundRef],
    );
    const prior = await findPrior();
    if (prior.rows[0]) {
      if (
        String(prior.rows[0].organization_id) !== organizationId
        || String(prior.rows[0].actor_user_id) !== userId
        || Number(prior.rows[0].delta) !== amount
      ) {
        throw new Error("enterprise_refund_ref_source_mismatch");
      }
      await client.query("COMMIT");
      return Number(prior.rows[0].balance_after);
    }
    const locked = await client.query(
      `SELECT shared_credits
         FROM enterprise_organizations
        WHERE id = $1
        FOR UPDATE`,
      [organizationId],
    );
    if (!locked.rows[0]) throw new Error("enterprise_not_found");
    const committedWhileWaiting = await findPrior();
    if (committedWhileWaiting.rows[0]) {
      if (
        String(committedWhileWaiting.rows[0].organization_id) !== organizationId
        || String(committedWhileWaiting.rows[0].actor_user_id) !== userId
        || Number(committedWhileWaiting.rows[0].delta) !== amount
      ) {
        throw new Error("enterprise_refund_ref_source_mismatch");
      }
      await client.query("COMMIT");
      return Number(committedWhileWaiting.rows[0].balance_after);
    }
    const next = Number(locked.rows[0].shared_credits) + amount;
    await client.query(
      `UPDATE enterprise_organizations
          SET shared_credits = $1, updated_at = now()
        WHERE id = $2`,
      [next, organizationId],
    );
    await client.query(
      `INSERT INTO enterprise_credit_ledger
         (organization_id, actor_user_id, delta, balance_after, reason, ref)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [organizationId, userId, amount, next, reason, refundRef],
    );
    await client.query("COMMIT");
    return next;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("[enterprise-credits] exact-source refund failed:", error);
    return null;
  } finally {
    client.release();
  }
}

export async function chargeEffectiveCredits(
  userId: string, amount: number, reason: string, ref: string,
): Promise<EffectiveCreditBalance> {
  const pool = getPool();
  if (!pool) throw new Error("database_unavailable");
  const organization = await activeOrganization(userId);
  if (!organization) {
    return { source: "personal", organizationId: null, balance: await chargeCredits(userId, amount, reason, ref) };
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const prior = await client.query(
      `SELECT balance_after FROM enterprise_credit_ledger WHERE ref = $1 LIMIT 1`, [ref],
    );
    if (prior.rows[0]) {
      await client.query("COMMIT");
      return { source: "enterprise", organizationId: organization.id, balance: Number(prior.rows[0].balance_after) };
    }
    const locked = await client.query(
      `SELECT shared_credits FROM enterprise_organizations
        WHERE id = $1 AND subscription_status = 'active' AND expires_at > now() FOR UPDATE`,
      [organization.id],
    );
    const balance = Number(locked.rows[0]?.shared_credits ?? -1);
    if (balance < amount) throw new InsufficientCreditsError(Math.max(0, balance), amount);
    const next = balance - amount;
    await client.query(`UPDATE enterprise_organizations SET shared_credits = $1, updated_at = now() WHERE id = $2`, [next, organization.id]);
    await client.query(
      `INSERT INTO enterprise_credit_ledger (organization_id, actor_user_id, delta, balance_after, reason, ref)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [organization.id, userId, -amount, next, reason, ref],
    );
    await client.query("COMMIT");
    return { source: "enterprise", organizationId: organization.id, balance: next };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function refundEffectiveCredits(
  userId: string, amount: number, reason: string, refundRef: string, chargeRef: string,
): Promise<number | null> {
  const pool = getPool();
  if (!pool) return null;
  const original = await pool.query(
    `SELECT organization_id FROM enterprise_credit_ledger WHERE ref = $1 AND delta < 0 LIMIT 1`, [chargeRef],
  );
  if (!original.rows[0]) return refundCredits(userId, amount, reason, refundRef);
  const organizationId = String(original.rows[0].organization_id);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const prior = await client.query(`SELECT balance_after FROM enterprise_credit_ledger WHERE ref = $1 LIMIT 1`, [refundRef]);
    if (prior.rows[0]) { await client.query("COMMIT"); return Number(prior.rows[0].balance_after); }
    const locked = await client.query(`SELECT shared_credits FROM enterprise_organizations WHERE id = $1 FOR UPDATE`, [organizationId]);
    if (!locked.rows[0]) throw new Error("enterprise_not_found");
    const next = Number(locked.rows[0].shared_credits) + amount;
    await client.query(`UPDATE enterprise_organizations SET shared_credits = $1, updated_at = now() WHERE id = $2`, [next, organizationId]);
    await client.query(
      `INSERT INTO enterprise_credit_ledger (organization_id, actor_user_id, delta, balance_after, reason, ref)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [organizationId, userId, amount, next, reason, refundRef],
    );
    await client.query("COMMIT");
    return next;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("[enterprise-credits] refund failed:", error);
    return null;
  } finally { client.release(); }
}

export async function listEffectiveCreditLedger(userId: string, limit = 100): Promise<LedgerEntry[]> {
  const organization = await activeOrganization(userId);
  const pool = getPool();
  if (!organization || !pool) return listCreditLedger(userId, limit);
  const { rows } = await pool.query(
    `SELECT id, delta, balance_after, reason, created_at FROM enterprise_credit_ledger
      WHERE organization_id = $1 AND actor_user_id = $2 ORDER BY created_at DESC LIMIT $3`,
    [organization.id, userId, limit],
  );
  return rows.map((row) => ({ id: String(row.id), delta: Number(row.delta), balance_after: Number(row.balance_after), reason: String(row.reason), created_at: String(row.created_at) }));
}
