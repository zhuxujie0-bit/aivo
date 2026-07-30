import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("development auth bypass accepts the legacy dev-login cookie without PostgreSQL", () => {
  const source = fs.readFileSync("src/lib/user-session.ts", "utf8");

  assert.match(
    source,
    /if \(isDevelopmentAuthBypassEnabled\(\)\)[\s\S]*?ok: true/,
  );
});

test("development password login accepts admin 123456 before optional server credentials", () => {
  const source = fs.readFileSync("src/app/api/auth/route.ts", "utf8");

  const bypassIndex = source.indexOf("isDevelopmentAuthBypassEnabled()");
  const configIndex = source.indexOf("const usersJson = process.env.USERS_JSON;");

  assert.match(source, /DEVELOPMENT_ADMIN_USERNAME = "admin"/);
  assert.match(source, /DEVELOPMENT_ADMIN_PASSWORD = "123456"/);
  assert.notEqual(bypassIndex, -1, "expected a local admin password bypass");
  assert.notEqual(configIndex, -1, "expected server credential configuration lookup");
  assert.ok(
    bypassIndex < configIndex,
    "the local password bypass must run before missing server credential configuration",
  );
});
