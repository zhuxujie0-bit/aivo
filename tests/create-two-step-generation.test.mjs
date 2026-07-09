import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync("src/app/agent/inspiration/page.tsx", "utf8");

test("AI optimization step no longer auto-generates an image when expand-prompt is unavailable", () => {
  assert.doesNotMatch(
    source,
    /AI优化暂时不可用，已自动切换为直接生成/,
    "the first click from create/workbench should never silently fall back to direct image generation",
  );

  assert.doesNotMatch(
    source,
    /handleGenerateWithPrompt\(fallback, isVideoMode, context, effectiveRatio, false\);/,
    "expand-prompt failure should stay in the prompt-planning stage instead of jumping straight into image generation",
  );

  assert.match(
    source,
    /已提供基础方案，请先确认后再生成/,
    "when prompt expansion fails, the workspace should keep the user in the style-selection step",
  );
});
