import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("admin can open and provision contact-led custom enterprises", async () => {
  const layout = await read("src/app/admin/layout.tsx");
  const page = await read("src/app/admin/enterprises/page.tsx");
  assert.match(layout, /\/admin\/enterprises/);
  assert.match(page, /\/api\/admin\/enterprises/);
  assert.match(page, /开通定制企业/);
  assert.match(page, /40 个子账号/);
});
