import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("asset generation video cards do not eagerly load every video in the grid", async () => {
  const source = await read("src/app/agent/asset/page.tsx");
  const start = source.indexOf("const renderGenerationCard = (g: Generation)");
  const end = source.indexOf("const renderCreativeEntry", start);
  assert.ok(start >= 0 && end > start, "renderGenerationCard should exist");
  const renderGenerationCard = source.slice(start, end);

  assert.doesNotMatch(
    renderGenerationCard,
    /isVideo && mediaUrl \? \(\s*<video\s+src=\{mediaUrl\}/,
    "grid cards must not directly render a video tag when a generated video exists",
  );
  assert.match(
    renderGenerationCard,
    /activeVideoPreviewId\s*===\s*g\.id/,
    "video src should be gated behind an explicit per-card preview state",
  );
  assert.match(
    renderGenerationCard,
    /preload="none"/,
    "even opened previews should avoid automatic metadata loading",
  );
  assert.doesNotMatch(
    renderGenerationCard,
    /preload="metadata"/,
    "opened previews should not request metadata before the user presses play",
  );
});
