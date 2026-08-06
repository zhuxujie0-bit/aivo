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

  assert.match(store, /export async function markServiceMediaJobCharged/);
  assert.match(store, /export async function claimServiceMediaJobRefund/);
  assert.match(store, /export async function markServiceMediaJobRefunded/);
  assert.match(store, /FOR UPDATE/);
  assert.match(store, /credit_state = 'charged'/);
  assert.match(store, /credit_state = 'refunding'/);
  assert.match(store, /credit_state = 'refunded'/);
  assert.match(store, /serviceAccountId:\s*`account:\$\{principal\.clientId\}`/);
  assert.match(store, /credit_state IN \('charged', 'refunding'\)/);
  assert.match(store, /current\.creditState === "refunding"/);
  assert.match(store, /state IN \('failed', 'cancelled'\)/);
  assert.match(store, /creditAmount:\s*serviceMediaOperationCost\(command\.operation\)/);
});
