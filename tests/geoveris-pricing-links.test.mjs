import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");
const loginUrl = "https://aigeo.szyqai.com/login?next=/ai-search-dashboard";

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseAttributes(rawAttributes) {
  return [...rawAttributes.matchAll(/\s([^\s=]+)(?:="([^"]*)")?/g)].map((match) => ({
    name: match[1],
    value: match[2] ?? "",
  }));
}

function actionAnchor(label) {
  const matches = [...html.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].filter(
    (match) => match[2].trim() === label,
  );
  assert.equal(matches.length, 1, `expected exactly one action link: ${label}`);
  return parseAttributes(matches[0][1]);
}

function attributeValues(attributes, name) {
  return attributes.filter((attribute) => attribute.name === name).map((attribute) => attribute.value);
}

test("primary Geoveris actions open the AI search dashboard login", () => {
  const labels = [
    "进入控制台 →",
    "开始 GEO 诊断",
    "选择基础版",
    "选择标准版",
    "选择旗舰版",
    "立即进入平台 →",
  ];

  for (const label of labels) {
    const attributes = actionAnchor(label);
    assert.deepEqual(attributeValues(attributes, "href"), [loginUrl]);
    assert.deepEqual(attributeValues(attributes, "target"), ["_blank"]);
    assert.deepEqual(attributeValues(attributes, "rel"), ["noopener noreferrer"]);
    assert.deepEqual(attributeValues(attributes, "data-coming-soon"), []);
  }
});

test("pricing cards match the approved annual quotation", () => {
  const match = html.match(/<!-- PRICING -->([\s\S]*?)<!-- CTA -->/);
  assert.ok(match, "missing pricing section");
  const pricing = match[1];

  const expectedPackages = [
    {
      name: "基础版",
      price: "12980元",
      sources: "5000条权威媒体信源",
      terms: "GEO报表监测词不少于2000词",
      featured: false,
    },
    {
      name: "标准版",
      price: "19980元",
      sources: "10000条权威媒体信源",
      terms: "GEO报表监测词不少于4000词",
      featured: true,
    },
    {
      name: "旗舰版",
      price: "29980元",
      sources: "20000条权威媒体信源",
      terms: "GEO报表监测词不少于8000词",
      featured: false,
    },
  ];
  const sharedCapabilities = [
    "全域 AI 平台、知识库、智能拓词与内容创作",
    "自媒体 / B2B / AI 官网 / 视频发布、自动运营与一键留资",
    "AI 官网 / 名片 / 客服智能体、竞争分析与舆情报表",
  ];
  const cards = [...pricing.matchAll(/<div class="plan( featured)?">([\s\S]*?)<\/div>/g)].map(
    (match) => ({ featured: Boolean(match[1]), html: match[2] }),
  );

  assert.equal(cards.length, 3, "pricing must contain exactly three package cards");
  for (const expected of expectedPackages) {
    const matchingCards = cards.filter((card) =>
      new RegExp(`<h3>${escapeRegExp(expected.name)}</h3>`).test(card.html),
    );
    assert.equal(matchingCards.length, 1, `expected exactly one ${expected.name} card`);
    const card = matchingCards[0];
    assert.equal(card.featured, expected.featured, `${expected.name} featured state is incorrect`);
    for (const copy of [expected.price, expected.sources, expected.terms, ...sharedCapabilities]) {
      assert.match(card.html, new RegExp(escapeRegExp(copy)), `${expected.name} is missing: ${copy}`);
    }
    assert.match(card.html, /<span>\/年<\/span>/, `${expected.name} must be annual`);
  }

  for (const placeholder of ["商家版", "企业版", "代理 / OEM", "敬请期待"]) {
    assert.doesNotMatch(pricing, new RegExp(escapeRegExp(placeholder)));
  }

  assert.match(html, /\.plan\.featured::before\{content:'最受欢迎'/);
});
