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

test("WeChat relay signatures reject tampered and stale login events", async () => {
  const { signWeChatLoginRelay, verifyWeChatLoginRelay } =
    await loadTypeScriptModule("src/lib/wechat-login-relay.ts");
  const secret = "wechat-relay-test-secret";
  const payload = {
    scene: "login_dev_scene",
    openid: "openid-123",
    timestamp: 1_700_000_000_000,
  };
  const signature = signWeChatLoginRelay(payload, secret);

  assert.equal(
    verifyWeChatLoginRelay(payload, signature, secret, payload.timestamp + 30_000),
    true,
  );
  assert.equal(
    verifyWeChatLoginRelay({ ...payload, openid: "attacker" }, signature, secret, payload.timestamp + 30_000),
    false,
  );
  assert.equal(
    verifyWeChatLoginRelay(payload, signature, secret, payload.timestamp + 301_000),
    false,
  );
});

test("WeChat callback relays scenes missing from the callback database", async () => {
  const callback = await read("src/app/api/auth/wechat/callback/route.ts");
  const relay = await read("src/app/api/auth/wechat/relay/route.ts");
  const dataLayer = await read("src/lib/supabase.ts");

  assert.match(callback, /const authorized = await authorizeWeChatLoginEvent/);
  assert.match(callback, /if \(!authorized\)[\s\S]*relayWeChatLoginEvent/);
  assert.match(relay, /verifyWeChatLoginRelay/);
  assert.match(relay, /authorizeWeChatLoginEvent/);
  assert.match(dataLayer, /export async function authorizeScene[\s\S]*Promise<boolean>/);
  assert.match(dataLayer, /return result\.rowCount === 1/);
});
