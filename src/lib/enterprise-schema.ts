import { getPool } from "@/lib/pg";

export const ENTERPRISE_SCHEMA_SQL = `
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS enterprise_plan_code TEXT;
  ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS enterprise_member_limit INTEGER;
  UPDATE credit_packages
     SET enterprise_plan_code = 'flagship_12800', enterprise_member_limit = 20
   WHERE title IN ('旗舰团队', '旗舰团队-月')
     AND price_fen IN (1280000, 129900);

  CREATE TABLE IF NOT EXISTS enterprise_organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    plan_code TEXT NOT NULL CHECK (plan_code IN ('flagship_12800', 'custom_29800')),
    member_limit INTEGER NOT NULL CHECK (member_limit IN (20, 40)),
    shared_credits BIGINT NOT NULL DEFAULT 0 CHECK (shared_credits >= 0),
    subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('pending','active','expired','suspended')),
    subscription_order_id UUID UNIQUE REFERENCES orders(id) ON DELETE SET NULL,
    starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (expires_at > starts_at),
    CHECK ((plan_code = 'flagship_12800' AND member_limit = 20) OR (plan_code = 'custom_29800' AND member_limit = 40))
  );
  CREATE TABLE IF NOT EXISTS enterprise_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES enterprise_organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner','member')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    removed_at TIMESTAMPTZ,
    UNIQUE (organization_id, user_id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uq_enterprise_members_active_user ON enterprise_members(user_id) WHERE status = 'active';
  CREATE UNIQUE INDEX IF NOT EXISTS uq_enterprise_owner_membership ON enterprise_members(organization_id) WHERE role = 'owner' AND status = 'active';
  CREATE INDEX IF NOT EXISTS idx_enterprise_members_org_active ON enterprise_members(organization_id, role) WHERE status = 'active';
  CREATE TABLE IF NOT EXISTS enterprise_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES enterprise_organizations(id) ON DELETE CASCADE,
    phone TEXT NOT NULL CHECK (phone ~ '^1[3-9][0-9]{9}$'), status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','cancelled','expired')),
    invited_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT, accepted_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), accepted_at TIMESTAMPTZ
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uq_enterprise_pending_invite_phone ON enterprise_invites(organization_id, phone) WHERE status = 'pending';
  CREATE INDEX IF NOT EXISTS idx_enterprise_invites_phone_pending ON enterprise_invites(phone, expires_at) WHERE status = 'pending';
  CREATE TABLE IF NOT EXISTS enterprise_credit_ledger (
    id BIGSERIAL PRIMARY KEY, organization_id UUID NOT NULL REFERENCES enterprise_organizations(id) ON DELETE CASCADE,
    actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT, delta BIGINT NOT NULL CHECK (delta <> 0),
    balance_after BIGINT NOT NULL CHECK (balance_after >= 0), reason TEXT NOT NULL, ref VARCHAR(120),
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uq_enterprise_credit_ledger_ref ON enterprise_credit_ledger(ref) WHERE ref IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS uq_enterprise_credit_ledger_order_reason ON enterprise_credit_ledger(order_id, reason) WHERE order_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_enterprise_credit_ledger_org_created ON enterprise_credit_ledger(organization_id, created_at DESC);
`;

let migrationPromise: Promise<void> | null = null;

export async function ensureEnterpriseSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  if (!migrationPromise) {
    migrationPromise = pool.query(ENTERPRISE_SCHEMA_SQL).then(() => undefined);
  }
  try {
    await migrationPromise;
  } catch (error) {
    migrationPromise = null;
    console.error("[enterprise-schema] migration failed:", error);
    throw error;
  }
}
