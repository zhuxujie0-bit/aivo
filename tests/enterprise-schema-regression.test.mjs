import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("enterprise schema fixes plan limits and enforces one active membership", async () => {
  const sql = await read("supabase/migrations/0021_enterprise_accounts.sql");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS enterprise_organizations/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS enterprise_members/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS enterprise_invites/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS enterprise_credit_ledger/i);
  assert.match(sql, /CREATE UNIQUE INDEX[\s\S]*enterprise_members[\s\S]*user_id/i);
  assert.match(sql, /member_limit IN \(20, 40\)/i);
  assert.match(sql, /enterprise_plan_code = 'flagship_12800'/i);
  assert.match(sql, /enterprise_member_limit = 20/i);
});

test("server startup applies enterprise schema before background work", async () => {
  const instrumentation = await read("src/instrumentation.node.ts");
  const schema = await read("src/lib/enterprise-schema.ts");
  assert.match(instrumentation, /ensureEnterpriseSchema/);
  assert.ok(
    instrumentation.indexOf("await ensureEnterpriseSchema") <
      instrumentation.indexOf("started = true"),
  );
  assert.match(schema, /0021_enterprise_accounts\.sql|ENTERPRISE_SCHEMA_SQL/);
});

test("enterprise setup script refuses unsafe databases", async () => {
  const script = await read("scripts/setup-enterprise-accounts.mts");
  assert.match(script, /ALLOW_LOCAL_ENTERPRISE_TEST/);
  assert.match(script, /Refusing to migrate a non-test database/);
  assert.match(script, /0021_enterprise_accounts\.sql/);
});
