import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("composer upload trigger uses a native label linked to its file input", () => {
  const source = fs.readFileSync("src/app/agent/inspiration/page.tsx", "utf8");

  assert.match(source, /<label[\s\S]*?htmlFor="composer-media-upload"/);
  assert.match(source, /<input[\s\S]*?id="composer-media-upload"[\s\S]*?type="file"/);
});
