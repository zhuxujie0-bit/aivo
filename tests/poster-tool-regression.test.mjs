import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const page = readFileSync("src/app/agent/aiTool/poster/page.tsx", "utf-8");

test("poster tool falls back when prompt optimization is unavailable", () => {
  assert.match(
    page,
    /AI 优化暂时不可用/,
    "poster page should tell the user when prompt optimization falls back",
  );
  assert.match(
    page,
    /setOptimizedPrompt\(fallbackPrompt\)/,
    "poster page should still unlock generation with the base poster prompt",
  );
});

test("poster generation surfaces API errors instead of swallowing them", () => {
  assert.match(
    page,
    /lastGenerateError/,
    "poster generation should preserve the API error when every image request fails",
  );
  assert.match(
    page,
    /res\.ok && data\?\.imageUrl/,
    "poster generation should only treat successful image responses as created images",
  );
});
