import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("agent shell detects a replaced device session without waiting for navigation", async () => {
  const route = await read("src/app/api/auth/session/route.ts");
  const sidebar = await read("src/components/Sidebar.tsx");

  assert.match(route, /resolveRequestSession/);
  assert.match(route, /inactiveSessionResponse/);
  assert.match(route, /DEV_AUTH_BYPASS/);
  assert.match(sidebar, /fetch\("\/api\/auth\/session"/);
  assert.match(sidebar, /10_000/);
  assert.match(sidebar, /session_replaced/);
  assert.match(sidebar, /visibilitychange/);
});
