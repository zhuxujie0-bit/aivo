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

test("development account endpoint returns a local test user without PostgreSQL", () => {
  const source = fs.readFileSync("src/app/api/account/route.ts", "utf8");

  assert.match(source, /isDevelopmentAuthBypassEnabled/);
  assert.match(source, /DEV_AUTH_BYPASS === "1"/);
  assert.match(source, /developmentAccountUser/);
  assert.match(source, /本地测试账号/);
  assert.match(source, /if \(!user && isDevelopmentAuthBypassEnabled\(\)\)/);
  assert.match(source, /return NextResponse\.json\(\{ user: developmentAccountUser\(session\.userId\) \}\)/);
});

test("development user profile endpoint returns a local test profile without PostgreSQL", () => {
  const source = fs.readFileSync("src/app/api/user/me/route.ts", "utf8");

  assert.match(source, /isDevelopmentAuthBypassEnabled/);
  assert.match(source, /DEV_AUTH_BYPASS === "1"/);
  assert.match(source, /developmentProfileResponse/);
  assert.match(source, /本地测试账号/);
  assert.match(source, /if \(!user && isDevelopmentAuthBypassEnabled\(\)\)/);
  assert.match(source, /return NextResponse\.json\(developmentProfileResponse\(session\.userId\)\)/);
});
