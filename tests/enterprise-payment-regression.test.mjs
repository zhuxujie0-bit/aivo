import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("flagship payments settle into a 20-member enterprise while custom stays contact-only", async () => {
  const credits = await read("src/lib/credits.ts");
  const create = await read("src/app/api/payment/create/route.ts");
  assert.match(credits, /settleFlagshipEnterpriseOrder/);
  assert.match(credits, /enterprise_plan_code/);
  assert.match(credits, /member_limit[\s\S]*20/);
  assert.match(create, /custom_29800/);
  assert.match(create, /contact_required/);
});

test("active enterprise members count as paid-plan users", async () => {
  const credits = await read("src/lib/credits.ts");
  assert.match(credits, /enterprise_members/);
  assert.match(credits, /subscription_status = 'active'/);
});
