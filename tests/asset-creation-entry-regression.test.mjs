import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const assetPageUrl = new URL("../src/app/agent/asset/page.tsx", import.meta.url);

test("empty image assets keep a direct entry back to image creation", async () => {
  const assetPage = await readFile(assetPageUrl, "utf8");

  assert.match(assetPage, /href="\/agent\/create"/);
  assert.match(assetPage, /t\("图片创作", "Create Image"\)/);
});
