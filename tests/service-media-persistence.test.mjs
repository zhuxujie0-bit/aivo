import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("service media migration persists jobs, idempotency, events and audit-only ledger entries", async () => {
  const sql = await source("sql/0032_service_media_jobs.sql");

  assert.match(sql, /CREATE TABLE IF NOT EXISTS service_media_jobs/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS service_media_idempotency/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS service_media_events/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS service_media_ledger/i);
  assert.match(sql, /workspace_id/i);
  assert.match(sql, /service_account_id/i);
  assert.match(sql, /UNIQUE\s*\(service_account_id,\s*workspace_id,\s*idempotency_key\)/i);
});

test("service media store serializes idempotency, state changes and event replay", async () => {
  const store = await source("src/lib/service-media/store.ts");

  assert.match(store, /pg_advisory_xact_lock/);
  assert.match(store, /IDEMPOTENCY_CONFLICT/);
  assert.match(store, /FOR UPDATE/);
  assert.match(store, /appendServiceMediaEvent/);
  assert.match(store, /listServiceMediaEventsAfter/);
  assert.match(store, /recordServiceMediaLedger/);
  assert.match(store, /JOB_NOT_CANCELLABLE/);
});

test("service media account billing migration adds api-client ownership and durable settlement columns", async () => {
  const [migration, store] = await Promise.all([
    source("sql/0033_service_media_account_billing.sql"),
    source("src/lib/service-media/store.ts"),
  ]);

  assert.match(migration, /ADD COLUMN IF NOT EXISTS api_client_id UUID/i);
  assert.match(migration, /credit_user_id UUID/i);
  assert.match(migration, /credit_amount INTEGER NOT NULL DEFAULT 0/i);
  assert.match(migration, /credit_ref VARCHAR\(160\)/i);
  assert.match(migration, /credit_source VARCHAR\(32\)/i);
  assert.match(migration, /credit_organization_id UUID/i);
  assert.match(migration, /credit_state VARCHAR\(16\) NOT NULL DEFAULT 'unbilled'/i);
  assert.match(migration, /CHECK\s*\(credit_state IN \('unbilled', 'pending', 'charged', 'refunding', 'refunded'\)\)/i);
  assert.match(migration, /DROP CONSTRAINT IF EXISTS service_media_jobs_credit_state_check/i);
  assert.match(migration, /UNIQUE INDEX .*credit_ref/i);
  assert.doesNotMatch(migration, /RENAME COLUMN service_account_id TO api_client_id/i);

  assert.match(store, /api_client_id/);
  assert.match(store, /credit_user_id/);
  assert.match(store, /credit_amount/);
  assert.match(store, /credit_ref/);
  assert.match(store, /credit_source/);
  assert.match(store, /credit_organization_id/);
  assert.match(store, /credit_state/);
  assert.match(store, /api_client_id = \$1 AND workspace_id = \$2/);
  assert.match(store, /`account:\$\{principal\.clientId\}`/);
  assert.doesNotMatch(store, /serviceAccountId:\s*principal\.clientId/);
});
