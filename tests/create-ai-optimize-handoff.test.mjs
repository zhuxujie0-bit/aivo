import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const inspirationPage = readFileSync("src/app/agent/inspiration/page.tsx", "utf8");

test("create handoff preserves AI optimization instead of forcing direct generation", () => {
  assert.doesNotMatch(
    inspirationPage,
    /const aiOpt = false;/,
    "workspace should not hard-disable AI optimization when loading pending generation from create",
  );

  assert.match(
    inspirationPage,
    /typeof payload\.aiOptimize === "boolean" \? payload\.aiOptimize : true/,
    "workspace should inherit the composer AI optimization choice and default it to on",
  );

  assert.match(
    inspirationPage,
    /setUseAIOptimization\(aiOpt\)/,
    "workspace should still restore the carried AI optimization flag into local state",
  );
});
