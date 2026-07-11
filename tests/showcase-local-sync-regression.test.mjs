import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

test("local showcase manifest includes all 24 restored case packs", async () => {
  const manifestUrl = new URL("../public/showcase/manifest.json", import.meta.url);
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));

  assert.equal(manifest.length, 24);
  assert.deepEqual(
    manifest.map((item) => item.id),
    Array.from({ length: 24 }, (_, index) => String(index + 1).padStart(2, "0")),
  );
  assert.equal(manifest.at(-1)?.title, "广港冻柠茶");

  for (const item of manifest) {
    for (const source of [item.main, item.preview, ...item.details]) {
      assert.match(source, /^\/showcase\//);
      await access(new URL(`../public${decodeURIComponent(source)}`, import.meta.url));
    }
  }
});
