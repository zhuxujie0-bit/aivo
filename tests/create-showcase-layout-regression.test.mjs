import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("equal-height showcase cases use a responsive grid instead of deferred multi-columns", async () => {
  const source = await readFile(new URL("../src/components/create/MasonryShowcase.tsx", import.meta.url), "utf8");
  assert.match(source, /ms-case-grid/);
  assert.match(source, /\.ms-case-grid\s*\{[\s\S]*display:\s*grid/);
  assert.match(source, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(source, /className=\{`ms-masonry\$\{filter === 'image' && caseCards\.length \? ' ms-case-grid' : ''\}`\}/);
});
