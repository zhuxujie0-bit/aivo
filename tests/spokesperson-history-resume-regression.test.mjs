import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync("src/app/agent/spokesperson/page.tsx", "utf8");

test("a restored result URL is terminal and cannot return the wizard to rendering", () => {
  assert.match(
    page,
    /const hasCompletedResult = Boolean\(resultUrl\)/,
    "the restored result URL must drive an explicit completed-result predicate",
  );
  assert.match(
    page,
    /<Stepper[\s\S]*?completedResult=\{hasCompletedResult\}/,
    "the stepper must receive the completed-result state",
  );
  assert.match(
    page,
    /completedResult && s\.n === 5/,
    "a completed result must disable the generating step",
  );
});

test("only confirmed rendering can submit a new video generation", () => {
  const handleRenderStart = page.indexOf("async function handleRender()");
  const pollingStart = page.indexOf("function startPolling(");
  assert.ok(handleRenderStart >= 0 && pollingStart > handleRenderStart, "expected render and polling handlers");

  const handleRender = page.slice(handleRenderStart, pollingStart);
  assert.match(handleRender, /postJSON<[\s\S]*?>\(\s*"\/api\/generate-video"/);
  assert.equal(
    (page.match(/"\/api\/generate-video"/g) || []).length,
    1,
    "the confirmed render handler must be the only generation submission path",
  );
});

test("only rendering jobs without a saved result resume polling", () => {
  assert.match(
    page,
    /const savedResultUrl = typeof outputs\.resultUrl === "string" \? outputs\.resultUrl : "";[\s\S]*?const hasSavedResult = Boolean\(savedResultUrl\);[\s\S]*?if \(hasSavedResult\)[\s\S]*?setStep\(6\);[\s\S]*?if\s*\(\s*!hasSavedResult\s*&&\s*job\.status === "rendering"/,
    "a saved result must win over any stale rendering status when restoring history",
  );
});
