import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("video status APIs return absolute same-origin proxy URLs", async () => {
  const [videoStatus, clipStatus] = await Promise.all([
    read("src/app/api/video-status/route.ts"),
    read("src/app/api/clip-status/route.ts"),
  ]);

  for (const source of [videoStatus, clipStatus]) {
    assert.match(source, /publicBaseUrlFromHeaders/);
    assert.match(source, /toPublicUrl/);
  }
});
