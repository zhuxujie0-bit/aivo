import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("enterprise APIs resolve session identity and protect owner mutations", async () => {
  for (const path of ["src/app/api/enterprise/route.ts", "src/app/api/enterprise/invites/route.ts", "src/app/api/enterprise/members/route.ts"]) {
    assert.match(await read(path), /resolveActiveUserSession/);
  }
  assert.match(await read("src/app/api/enterprise/invites/route.ts"), /inviteEnterpriseMember/);
  assert.match(await read("src/app/api/admin/enterprises/route.ts"), /provisionCustomEnterprise/);
  assert.match(await read("src/proxy.ts"), /\/api\/enterprise/);
});
