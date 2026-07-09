import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

test("local OpenAI clip pipeline script is included in deployment", async () => {
  const ignoreFile = await readFile(".vercelignore", "utf8");
  const activeIgnoreRules = ignoreFile
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

  assert.ok(
    !activeIgnoreRules.includes("/scripts/") && !activeIgnoreRules.includes("scripts/"),
    ".vercelignore must not exclude scripts/, because /api/clip-status runs scripts/local_clip_pipeline.py in production",
  );

  await stat("scripts/local_clip_pipeline.py");

  const runner = await readFile("src/lib/local-openai-clip.ts", "utf8");
  assert.match(runner, /scripts["']?,\s*["']local_clip_pipeline\.py/);
});
