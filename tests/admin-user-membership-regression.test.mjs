import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("admin user data exposes manually editable membership status", async () => {
  const data = await read("src/lib/admin-data.ts");
  const migration = await read("supabase/migrations/0022_user_membership_override.sql");

  assert.match(data, /membershipOverride/);
  assert.match(data, /isMember/);
  assert.match(data, /membership_override/);
  assert.match(data, /setUserMembership/);
  assert.match(data, /ALTER TABLE users ADD COLUMN IF NOT EXISTS membership_override BOOLEAN/);
  assert.match(data, /package_type = 'plan'/);

  assert.match(migration, /ALTER TABLE users/);
  assert.match(migration, /membership_override BOOLEAN/);
});

test("admin users page shows membership status beside account status and can change it", async () => {
  const page = await read("src/app/admin/users/page.tsx");

  assert.match(page, /会员状态/);
  assert.match(page, /isMember/);
  assert.match(page, /membershipOverride/);
  assert.match(page, /\/membership/);
  assert.match(page, /会员/);
  assert.match(page, /非会员/);
  assert.match(page, /setMembership/);
});

test("admin membership API validates and audits manual membership changes", async () => {
  const route = await read("src/app/api/admin/users/[id]/membership/route.ts");

  assert.match(route, /requireAdmin/);
  assert.match(route, /isMember/);
  assert.match(route, /setUserMembership/);
  assert.match(route, /writeAudit/);
  assert.match(route, /user-membership-update/);
});

test("paid-plan gate respects admin membership override before paid orders", async () => {
  const credits = await read("src/lib/credits.ts");

  assert.match(credits, /membership_override/);
  assert.match(credits, /override/);
  assert.match(credits, /cp\.package_type = 'plan'/);
  assert.match(credits, /return Boolean\(override\)/);
});
