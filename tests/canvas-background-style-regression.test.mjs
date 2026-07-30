import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("canvas background does not mix shorthand and image style properties", () => {
  const source = fs.readFileSync("src/app/agent/inspiration/page.tsx", "utf8");
  const canvasStyle = source.match(/RIGHT CANVAS[\s\S]*?style=\{\{([\s\S]*?)\}\}\s*onClick/);

  assert.ok(canvasStyle, "the infinite canvas style block should exist");
  assert.match(canvasStyle[1], /backgroundColor\s*:/);
  assert.doesNotMatch(canvasStyle[1], /\bbackground\s*:/);
});
