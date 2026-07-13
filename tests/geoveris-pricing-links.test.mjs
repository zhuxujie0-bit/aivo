import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");
const loginUrl = "https://aigeo.szyqai.com/login?next=/ai-search-dashboard";

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function anchorAttributes(label) {
  const match = html.match(new RegExp(`<a\\b([^>]*)>${escapeRegExp(label)}</a>`));
  assert.ok(match, `missing action link: ${label}`);
  return match[1];
}

test("primary Geoveris actions open the AI search dashboard login", () => {
  const labels = [
    "进入控制台 →",
    "立即开始优化",
    "选择基础版",
    "选择标准版",
    "选择旗舰版",
    "立即进入平台 →",
  ];

  for (const label of labels) {
    const attributes = anchorAttributes(label);
    assert.match(attributes, new RegExp(`href="${escapeRegExp(loginUrl)}"`));
    assert.match(attributes, /target="_blank"/);
    assert.match(attributes, /rel="noopener noreferrer"/);
    assert.doesNotMatch(attributes, /data-coming-soon/);
  }
});

test("pricing cards match the approved annual quotation", () => {
  const match = html.match(/<!-- PRICING -->([\s\S]*?)<!-- CTA -->/);
  assert.ok(match, "missing pricing section");
  const pricing = match[1];

  const expectedCopy = [
    "基础版",
    "12980元",
    "标准版",
    "19980元",
    "旗舰版",
    "29980元",
    "5000条权威媒体信源",
    "10000条权威媒体信源",
    "20000条权威媒体信源",
    "GEO报表监测词不少于2000词",
    "GEO报表监测词不少于4000词",
    "GEO报表监测词不少于8000词",
  ];

  for (const copy of expectedCopy) {
    assert.match(pricing, new RegExp(escapeRegExp(copy)), `missing pricing copy: ${copy}`);
  }

  for (const placeholder of ["商家版", "企业版", "代理 / OEM", "敬请期待"]) {
    assert.doesNotMatch(pricing, new RegExp(escapeRegExp(placeholder)));
  }

  assert.match(pricing, /class="plan featured"[\s\S]*?<h3>标准版<\/h3>/);
  assert.equal((pricing.match(/<span>\/年<\/span>/g) || []).length, 3);
});

