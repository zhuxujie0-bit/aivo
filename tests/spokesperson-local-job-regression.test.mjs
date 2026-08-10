import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("spokesperson wizard keeps an in-memory job when persistence returns null", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");
  const ensureStart = source.indexOf("const ensureJobId = useCallback");
  const ensureEnd = source.indexOf("  // A new visit is always a new creation session.");
  const ensureJobId = source.slice(ensureStart, ensureEnd);

  assert.ok(ensureStart > -1, "ensureJobId must exist");
  assert.ok(ensureEnd > ensureStart, "ensureJobId block must be bounded");
  assert.match(source, /function createLocalSpokespersonJobId/);
  assert.match(ensureJobId, /result\?\.job\?\.id \|\| createLocalSpokespersonJobId\(\)/);
  assert.doesNotMatch(ensureJobId, /if \(!id\) throw new Error/);
});

test("spokesperson uploads skip database binding for local in-memory jobs", async () => {
  const source = await read("src/app/api/upload/route.ts");

  assert.match(source, /function isLocalSpokespersonJobId/);
  assert.match(source, /spokespersonJobId\.startsWith\("local-"\)/);
  assert.match(source, /const shouldPersistSpokespersonJob = spokespersonJobId && !isLocalSpokespersonJobId\(spokespersonJobId\)/);
  assert.match(source, /if \(shouldPersistSpokespersonJob\)[\s\S]*?getJob/);
  assert.match(source, /if \(shouldPersistSpokespersonJob\)[\s\S]*?bindSpokespersonMedia/);
});
