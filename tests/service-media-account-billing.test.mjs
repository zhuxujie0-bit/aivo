import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("service media operation costs are server-side constants for every supported operation", async () => {
  const costs = await source("src/lib/service-media/costs.ts");

  assert.match(costs, /poster:\s*IMAGE_COST/);
  assert.match(costs, /product_image:\s*IMAGE_COST/);
  assert.match(costs, /scene_replace:\s*aiToolCost\("scene"\)/);
  assert.match(costs, /cutout:\s*aiToolCost\("cutout"\)/);
  assert.match(costs, /upscale:\s*aiToolCost\("upscale"\)/);
  assert.match(costs, /recolor:\s*aiToolCost\("recolor"\)/);
  assert.match(costs, /image_translate:\s*aiToolCost\("translate"\)/);
  assert.match(costs, /export function serviceMediaOperationCost/);
});

test("service media settlement store methods enforce locked one-way charge and refund transitions", async () => {
  const store = await source("src/lib/service-media/store.ts");

  assert.match(store, /export async function prepareServiceMediaJobCharge/);
  assert.match(store, /export async function markServiceMediaJobCharged/);
  assert.match(store, /export async function claimServiceMediaJobRefund/);
  assert.match(store, /export async function markServiceMediaJobRefunded/);
  assert.match(store, /export async function confirmOrDeletePendingServiceMediaJob/);
  assert.match(store, /FOR UPDATE/);
  assert.match(store, /credit_state = 'pending'/);
  assert.match(store, /credit_state = 'charged'/);
  assert.match(store, /credit_state = 'refunding'/);
  assert.match(store, /credit_state = 'refunded'/);
  assert.match(store, /serviceAccountId:\s*`account:\$\{principal\.clientId\}`/);
  assert.match(store, /credit_state IN \('charged', 'refunding'\)/);
  assert.match(store, /current\.creditState !== "pending"/);
  assert.match(store, /current\.creditState === "refunding"/);
  assert.match(store, /state IN \('failed', 'cancelled'\)/);
  assert.match(store, /state = 'queued'/);
  assert.match(store, /creditAmount:\s*serviceMediaOperationCost\(command\.operation\)/);
});

test("service media runner claims only charged account jobs while preserving legacy queued jobs", async () => {
  const store = await source("src/lib/service-media/store.ts");

  assert.match(store, /if \(current\.state !== "queued"\) return current;/);
  assert.match(
    store,
    /if \(current\.creditUserId && current\.creditState !== "charged"\) return current;/,
  );
  assert.match(
    store,
    /WHERE id = \$1\s+AND state = 'queued'\s+AND \(\s*credit_user_id IS NULL\s+OR credit_state = 'charged'\s*\)/s,
  );
});

test("service media billing persists pending debits, surfaces insufficient credits, and refunds from the original source", async () => {
  const [billing, runner] = await Promise.all([
    source("src/lib/service-media/billing.ts"),
    source("src/lib/service-media/runner.ts"),
  ]);

  assert.match(billing, /serviceMediaOperationCost\(current\.operation\)/);
  assert.match(billing, /getEffectiveBalance\(current\.creditUserId\)/);
  assert.match(billing, /prepareServiceMediaJobCharge/);
  assert.match(billing, /markServiceMediaJobCharged/);
  assert.match(billing, /confirmOrDeletePendingServiceMediaJob/);
  assert.match(billing, /chargeCredits:\s*chargeCreditsFromSource/);
  assert.match(billing, /refundCredits:\s*refundCreditsToSource/);
  assert.match(billing, /InsufficientCreditsError/);
  assert.match(billing, /AIVO_INSUFFICIENT_CREDITS/);
  assert.match(billing, /service-media:\$\{job\.id\}:charge/);
  assert.match(billing, /service-media:\$\{job\.id\}:refund/);
  assert.doesNotMatch(billing, /refundEffectiveCredits\(/);

  assert.match(runner, /refundServiceMediaJobIfNeeded/);
  assert.match(runner, /if \(finalJob\?\.state === "cancelled"\) await refundServiceMediaJobIfNeeded\(job\.id\)/);
  assert.match(runner, /await refundServiceMediaJobIfNeeded\(job\.id\)/);
});
