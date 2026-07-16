import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function loadTypeScriptModule(path) {
  const source = await read(path);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: path,
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled.outputText, "utf8").toString("base64")}#${Date.now()}-${Math.random()}`;
  return import(moduleUrl);
}

test("session cookie signs and verifies a per-login session id", async () => {
  process.env.SESSION_SECRET = "single-device-test-secret";
  const { signUidSession, verifyUidSession } = await loadTypeScriptModule("src/lib/session-cookie.ts");

  const cookie = signUidSession("user-123", "session-abc");
  assert.deepEqual(verifyUidSession(cookie), {
    userId: "user-123",
    sessionId: "session-abc",
    legacy: false,
  });

  assert.equal(verifyUidSession(cookie.replace("session-abc", "session-other")), null);
});

test("single-device session schema and login routes are wired", async () => {
  const migration = await read("supabase/migrations/0020_single_device_sessions.sql");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS active_session_id TEXT/i);
  assert.match(migration, /active_session_issued_at TIMESTAMPTZ/i);
  assert.match(migration, /active_session_user_agent TEXT/i);
  assert.match(migration, /active_session_ip TEXT/i);

  const smsVerify = await read("src/app/api/sms/verify/route.ts");
  const wechatStatus = await read("src/app/api/auth/wechat/status/route.ts");
  const bindPhone = await read("src/app/api/auth/wechat/bind-phone/route.ts");
  assert.match(smsVerify, /startUserSession/);
  assert.match(wechatStatus, /startUserSession/);
  assert.match(bindPhone, /setUserSessionCookies/);
});

test("protected user resolution checks the latest active session", async () => {
  const guard = await read("src/lib/credit-guard.ts");
  assert.match(guard, /await\s+resolveActiveUserSession/);
  assert.match(guard, /账号已在其他设备登录，请重新登录/);

  const profile = await read("src/app/api/user/me/route.ts");
  assert.match(profile, /resolveActiveUserSession/);
  assert.doesNotMatch(profile, /verifyUid\(/, "profile route must not trust a signed-but-stale uid directly");
});

test("development login creates a real active session instead of a legacy uid cookie", async () => {
  const devLogin = await read("src/app/api/dev-login/route.ts");

  assert.match(devLogin, /startUserSession\(userId, req\)/);
  assert.match(devLogin, /setUserSessionCookies\(res, userId, sessionId\)/);
  assert.match(devLogin, /if \(!sessionId\)/);
  assert.doesNotMatch(devLogin, /\bsignUid\(/);
  assert.doesNotMatch(devLogin, /SESSION_COOKIE_OPTS/);
});
