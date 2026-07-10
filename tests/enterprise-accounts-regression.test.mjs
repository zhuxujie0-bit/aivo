import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }
async function load(path) {
  const source = await read(path);
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}#${Math.random()}`);
}

test("enterprise plan policy excludes owner from child-account limits", async () => {
  const { enterprisePlanPolicy } = await load("src/lib/enterprise-policy.ts");
  assert.deepEqual(enterprisePlanPolicy("flagship_12800"), { memberLimit: 20, contactOnly: false });
  assert.deepEqual(enterprisePlanPolicy("custom_29800"), { memberLimit: 40, contactOnly: true });
});

test("invitation acceptance locks organization and counts active child members", async () => {
  const source = await read("src/lib/enterprise-accounts.ts");
  assert.match(source, /enterprise_organizations[\s\S]*FOR UPDATE/);
  assert.match(source, /role = 'member'[\s\S]*status = 'active'/);
  assert.match(source, /limit_reached/);
  assert.match(source, /BEGIN/);
  assert.match(source, /ROLLBACK/);
  assert.match(source, /COMMIT/);
});
