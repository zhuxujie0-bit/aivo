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
