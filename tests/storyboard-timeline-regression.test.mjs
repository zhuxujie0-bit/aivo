import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

async function loadTimelineModule() {
  const source = await readFile(new URL("../src/lib/storyboard-timeline.ts", import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}#${Date.now()}`);
}

test("30/45/60 秒成片使用固定镜头数，淡化后仍严格收口到目标时长", async () => {
  const { buildStoryboardTimeline } = await loadTimelineModule();
  const cases = [
    [30, 6],
    [45, 9],
    [60, 12],
  ];

  for (const [durationS, shots] of cases) {
    const plan = buildStoryboardTimeline(durationS, shots);
    assert.equal(plan.shotCount, shots);
    assert.equal(plan.targetDurationS, durationS);
    assert.ok(plan.clipDurationS >= 4 && plan.clipDurationS <= 15);
    assert.ok(
      Math.abs(plan.clipDurationS * shots - plan.transitionSec * (shots - 1) - durationS) < 0.00001,
    );
  }
});

test("缺失任一镜头时不允许进入拼接", async () => {
  const { assertCompleteStoryboardClips } = await loadTimelineModule();
  assert.throws(
    () => assertCompleteStoryboardClips(["https://example.test/1.mp4", null, "https://example.test/3.mp4"], 3),
    /第 2 镜/,
  );
});
