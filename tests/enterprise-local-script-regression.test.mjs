import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("enterprise local verification covers limits sessions credits and cleanup", async () => {
  const pkg = JSON.parse(await read("package.json"));
  const script = await read("scripts/verify-enterprise-accounts-local.mts");
  assert.equal(pkg.scripts["enterprise:setup"], "node --import tsx scripts/setup-enterprise-accounts.mts");
  assert.equal(pkg.scripts["enterprise:verify"], "node --import tsx scripts/verify-enterprise-accounts-local.mts");
  assert.match(script, /flagship child limit: 20/);
  assert.match(script, /custom child limit: 40/);
  assert.match(script, /independent parent\/child sessions/);
  assert.match(script, /shared credits and idempotent refund/);
  assert.match(script, /finally[\s\S]*cleanup/);
  assert.match(script, /Refusing to verify a non-test database/);
});
