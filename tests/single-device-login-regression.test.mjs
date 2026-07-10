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
  const {
    signAccessSession,
    signUid,
    signUidSession,
    verifyAccessSession,
    verifyUidSession,
  } = await loadTypeScriptModule("src/lib/session-cookie.ts");

  const cookie = signUidSession("user-123", "session-abc");
  assert.deepEqual(verifyUidSession(cookie), {
    userId: "user-123",
    sessionId: "session-abc",
    legacy: false,
  });
  assert.equal(verifyUidSession(cookie.replace("session-abc", "session-other")), null);
  assert.deepEqual(verifyUidSession(signUid("user-legacy")), {
    userId: "user-legacy",
    sessionId: null,
    legacy: true,
  });

  const accessCookie = signAccessSession("user:demo@example.com", "access-session");
  assert.deepEqual(verifyAccessSession(accessCookie), {
    accountKey: "user:demo@example.com",
    sessionId: "access-session",
  });
  assert.equal(verifyAccessSession(accessCookie.replace("access-session", "other")), null);
});

test("active session comparison rejects legacy and replaced sessions", async () => {
  const { evaluateSessionState } = await loadTypeScriptModule("src/lib/session-state.ts");
  assert.deepEqual(evaluateSessionState(null, null), {
    ok: false,
    status: 401,
    error: "未登录",
    replaced: false,
  });
  assert.equal(evaluateSessionState(null, "current").replaced, true);
  assert.equal(evaluateSessionState("old", "current").replaced, true);
  assert.equal(evaluateSessionState("current", "current").ok, true);

  const resolver = await read("src/lib/user-session.ts");
  assert.equal((resolver.match(/interval '7 days'/g) || []).length, 2);
});

test("login routes create a new active session and the schema stores it", async () => {
  const migration = await read("supabase/migrations/0020_single_device_sessions.sql");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS active_session_id TEXT/i);
  assert.match(migration, /active_session_issued_at TIMESTAMPTZ/i);
  assert.match(migration, /active_session_user_agent TEXT/i);
  assert.match(migration, /active_session_ip TEXT/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS access_sessions/i);

  const smsVerify = await read("src/app/api/sms/verify/route.ts");
  const wechatStatus = await read("src/app/api/auth/wechat/status/route.ts");
  const bindPhone = await read("src/app/api/auth/wechat/bind-phone/route.ts");
  const devLogin = await read("src/app/api/dev-login/route.ts");
  const accessLogin = await read("src/app/api/auth/route.ts");
  const dataLayer = await read("src/lib/supabase.ts");
  assert.match(smsVerify, /startUserSession/);
  assert.match(bindPhone, /setUserSessionCookies/);
  assert.match(devLogin, /startUserSession/);
  assert.match(devLogin, /setUserSessionCookies/);
  assert.match(devLogin, /NODE_ENV !== "development"\s*\|\|\s*process\.env\.DEV_AUTH_BYPASS !== "1"/);
  assert.match(accessLogin, /startAccessSession/);
  assert.match(accessLogin, /setAccessSessionCookies/);
  assert.match(accessLogin, /Array\.isArray/);
  assert.match(accessLogin, /ACCESS_CODE\?\.trim/);
  assert.match(accessLogin, /typeof raw\.username === "string"/);
  assert.match(accessLogin, /`user:\$\{username\}`/);
  assert.match(wechatStatus, /claimLoginSceneAndStartUserSession/);
  assert.doesNotMatch(wechatStatus, /consumeScene/);
  assert.match(dataLayer, /WHERE scene = \$4\s+AND status = 'pending'\s+AND expires_at > now\(\)/);
  const sessionLayer = await read("src/lib/user-session.ts");
  assert.match(sessionLayer, /WHERE scene = \$1 AND status = 'authorized'\s+AND expires_at > now\(\)/);
});

test("all protected requests reject a stale device session", async () => {
  const proxy = await read("src/proxy.ts");
  assert.match(proxy, /export async function proxy/);
  assert.match(proxy, /resolveRequestSession/);
  assert.match(proxy, /inactiveSessionResponse/);
  assert.doesNotMatch(proxy, /!hasDatabaseIdentity/);

  const guard = await read("src/lib/credit-guard.ts");
  assert.match(guard, /await\s+resolveRequestSession/);

  const profile = await read("src/app/api/user/me/route.ts");
  assert.match(profile, /resolveActiveUserSession/);
  assert.doesNotMatch(profile, /verifyUid\(/);

  const loginModal = await read("src/components/Auth/LoginModal.tsx");
  assert.match(loginModal, /session_replaced/);
  assert.match(loginModal, /账号已在其他设备登录，请重新登录/);
});

test("server startup applies the session schema before background work", async () => {
  const instrumentation = await read("src/instrumentation.node.ts");
  const schema = await read("src/lib/session-schema.ts");
  assert.match(instrumentation, /ensureSingleDeviceSessionSchema/);
  assert.ok(
    instrumentation.indexOf("await ensureSingleDeviceSessionSchema") <
      instrumentation.indexOf("started = true"),
  );
  assert.match(schema, /ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_id/i);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS access_sessions/i);
});

test("logout revokes only the current active session", async () => {
  const session = await read("src/lib/user-session.ts");
  const logout = await read("src/app/api/auth/logout/route.ts");
  assert.match(session, /active_session_id = \$2/);
  assert.match(session, /export async function endRequestSession/);
  assert.match(logout, /await endRequestSession\(req\)/);
  assert.match(logout, /status: 503/);
  await assert.rejects(read("src/app/api/logout/route.ts"), /ENOENT/);
});

test("development user fallback cannot activate in production", async () => {
  const guard = await read("src/lib/credit-guard.ts");
  const createPayment = await read("src/app/api/payment/create/route.ts");
  const paymentStatus = await read("src/app/api/payment/status/route.ts");
  assert.match(guard, /NODE_ENV === "development"/);
  assert.match(guard, /DEV_AUTH_BYPASS === "1"/);
  assert.match(createPayment, /devUserIdFallback/);
  assert.match(paymentStatus, /devUserIdFallback/);
  assert.match(guard, /isDevAuthBypassEnabled/);

  const purchased = await read("src/app/api/payment/purchased/route.ts");
  assert.match(purchased, /resolveRequestSession/);
  assert.match(purchased, /inactiveSessionResponse/);
});

test("logout clients stay signed in when server-side revocation fails", async () => {
  const logout = await read("src/lib/logout.ts");
  const avatar = await read("src/components/Auth/UserAvatar.tsx");
  assert.match(logout, /response\.ok/);
  assert.match(logout, /退出登录失败，请稍后重试/);
  assert.match(avatar, /response\.ok/);
  assert.match(avatar, /退出登录失败，请稍后重试/);
});
