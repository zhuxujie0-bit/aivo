import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const pagePath = new URL("../src/app/agent/inspiration/page.tsx", import.meta.url);

test("逐镜成片会展示提交、完成、重试、拼接和失败阶段，且提交数不冒充完成数", async () => {
  const source = await readFile(pagePath, "utf8");
  const start = source.indexOf("const handleGenerateFilm = async");
  const end = source.indexOf("// ── ≤15s 直出整条", start);
  const handler = source.slice(start, end);

  assert.match(handler, /const submittedShots = new Set<number>\(\)/);
  assert.match(handler, /const completedShots = new Set<number>\(\)/);
  assert.match(handler, /evt\.event === "clip" && evt\.status === "submitted"/);
  assert.match(handler, /已提交.*已完成/);
  assert.match(handler, /evt\.event === "clip" && evt\.status === "done"/);
  assert.match(handler, /evt\.event === "clip" && evt\.status === "retrying"/);
  assert.match(handler, /evt\.event === "stitching"/);
  assert.match(handler, /evt\.event === "error"/);
  assert.doesNotMatch(handler, /evt\.status === "submitted"[^\n]*doneN \+= 1/);
});
