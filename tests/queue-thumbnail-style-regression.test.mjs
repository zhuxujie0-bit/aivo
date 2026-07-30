import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("queue thumbnail does not mix background shorthand with backgroundImage", () => {
  const source = fs.readFileSync("src/components/QueuePanel.tsx", "utf8");
  const thumbnailStyle = source.match(/\/\* thumbnail \/ placeholder \*\/[\s\S]*?<div\s+style=\{\{([\s\S]*?)\}\}/);

  assert.ok(thumbnailStyle, "the queue thumbnail style block should exist");
  assert.match(thumbnailStyle[1], /backgroundColor\s*:/);
  assert.doesNotMatch(thumbnailStyle[1], /\bbackground\s*:/);
});
