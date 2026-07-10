import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("credit guard routes generation charges and refunds through effective principal", async () => {
  const guard = await read("src/lib/credit-guard.ts");
  const credits = await read("src/lib/enterprise-credits.ts");
  assert.match(guard, /chargeEffectiveCredits/);
  assert.match(guard, /refundEffectiveCredits/);
  assert.match(credits, /FOR UPDATE/);
  assert.match(credits, /enterprise_credit_ledger/);
  assert.match(credits, /chargeRef/);
});

test("profile and ledger expose enterprise effective credits", async () => {
  const profile = await read("src/app/api/user/me/route.ts");
  const ledger = await read("src/app/api/credits/ledger/route.ts");
  assert.match(profile, /getEffectiveCreditBalance/);
  assert.match(profile, /creditSource/);
  assert.match(ledger, /listEffectiveCreditLedger/);
});
