import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");

test("Geoveris homepage matches the approved visual artifact", () => {
  assert.match(html, /<title>宸域 GEO · 品牌 AI 可见度增长平台<\/title>/);
  assert.match(html, /href="assets\/brand\/geoveris-favicon-32\.png"/);
  assert.match(html, /<h1>让你的企业，进入<br><span class="signal-text">AI 采购推荐名单<\/span><\/h1>/);
  assert.match(html, /class="answer-mock"/);
  assert.match(html, /id="signal-canvas"/);
  assert.match(html, /@media \(prefers-reduced-motion: reduce\)/);
});
