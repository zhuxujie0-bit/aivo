import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("admin can inspect bounded recent generation failures without exposing them publicly", async () => {
  const route = await read("src/app/api/admin/generation-failures/route.ts");

  assert.match(route, /requireAdmin/);
  assert.match(route, /FROM generated_assets/);
  assert.match(route, /status = 'failed'/);
  assert.match(route, /context = \$1/);
  assert.match(route, /Math\.min\(100/);
  assert.match(route, /ORDER BY created_at DESC/);
  assert.match(route, /error/);
  assert.match(route, /information_schema\.columns/);
  assert.match(route, /columns/);
});
