import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");
const productUrl = "https://aigeo.szyqai.com/geo/home";
const expectedActions = [
  { label: "进入后台", href: productUrl },
  { label: "开始 GEO 诊断", href: "#", onclick: "openQrModal(); return false;" },
  { label: "选择基础版", href: productUrl },
  { label: "选择标准版", href: productUrl },
  { label: "选择旗舰版", href: productUrl },
  { label: "选择特殊行业版", href: productUrl },
  { label: "开始 GEO 诊断 →", href: "#", onclick: "openQrModal(); return false;" },
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseAttributes(rawAttributes) {
  return [...rawAttributes.matchAll(/\s([^\s=]+)(?:="([^"]*)")?/g)].map((match) => ({
    name: match[1],
    value: match[2] ?? "",
  }));
}

function attributeValues(attributes, name) {
  return attributes.filter((attribute) => attribute.name === name).map((attribute) => attribute.value);
}

function actionAnchors(source) {
  return [...source.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)]
    .map((match) => ({ attributes: parseAttributes(match[1]), label: match[2].trim() }))
    .filter(({ attributes }) => attributeValues(attributes, "class").some((value) => value.split(/\s+/).includes("btn")));
}

function assertApprovedActionLinks(source) {
  const actions = actionAnchors(source);
  assert.deepEqual(
    actions.map(({ label }) => label),
    expectedActions.map(({ label }) => label),
    "CTA labels must match the approved action links",
  );

  for (const [index, { attributes, label }] of actions.entries()) {
    const expected = expectedActions[index];
    assert.deepEqual(attributeValues(attributes, "href"), [expected.href], `CTA ${label} must use approved href`);
    assert.deepEqual(attributeValues(attributes, "onclick"), expected.onclick ? [expected.onclick] : []);
    assert.deepEqual(attributeValues(attributes, "data-coming-soon"), []);
  }
}

test("primary Geoveris actions use the approved product and diagnosis destinations", () => {
  assertApprovedActionLinks(html);
});

test("pricing cards match the approved annual quotation", () => {
  const match = html.match(/<section class="content-section pricing-section" id="pricing">([\s\S]*?)<\/section>/);
  assert.ok(match, "missing pricing section");
  const pricing = match[1];
  const expectedPackages = [
    { name: "基础版", price: "12980元", sources: "5000条权威媒体信源", terms: "GEO报表监测词不少于2000词", featured: false },
    { name: "标准版", price: "19980元", sources: "10000条权威媒体信源", terms: "GEO报表监测词不少于4000词", featured: true },
    { name: "旗舰版", price: "29980元", sources: "20000条权威媒体信源", terms: "GEO报表监测词不少于8000词", featured: false },
    { name: "特殊行业", price: "29980元", sources: "5000条权威媒体信源", terms: "GEO报表监测词不少于1000词", featured: false, extraCapabilities: ["行业合规审核、敏感词库、内容预审"] },
  ];
  const sharedCapabilities = [
    "全域 AI 平台、知识库、智能拓词与内容创作",
    "自媒体 / B2B / AI 官网 / 视频发布、自动运营与一键留资",
    "AI 官网 / 名片 / 客服智能体、竞争分析与舆情报表",
  ];
  const cards = [...pricing.matchAll(/<div class="plan( featured)?">([\s\S]*?)<\/div>/g)].map(
    (card) => ({ featured: Boolean(card[1]), html: card[2] }),
  );

  assert.equal(cards.length, 4, "pricing must contain exactly four package cards");
  for (const expected of expectedPackages) {
    const matchingCards = cards.filter((card) => new RegExp(`<h3>${escapeRegExp(expected.name)}</h3>`).test(card.html));
    assert.equal(matchingCards.length, 1, `expected exactly one ${expected.name} card`);
    const card = matchingCards[0];
    assert.equal(card.featured, expected.featured, `${expected.name} featured state is incorrect`);
    for (const copy of [expected.price, expected.sources, expected.terms, ...sharedCapabilities, ...(expected.extraCapabilities ?? [])]) {
      assert.match(card.html, new RegExp(escapeRegExp(copy)), `${expected.name} is missing: ${copy}`);
    }
    assert.match(card.html, /<span>\/年<\/span>/, `${expected.name} must be annual`);
  }

  for (const placeholder of ["商家版", "企业版", "代理 / OEM", "敬请期待"]) {
    assert.doesNotMatch(pricing, new RegExp(escapeRegExp(placeholder)));
  }
});

test("CTA validation rejects mutated links", () => {
  const mutations = [
    {
      html: html.replace('href="https://aigeo.szyqai.com/geo/home"', 'href="https://wrong.example/"'),
      error: /must use approved href/,
    },
    {
      html: `${html}\n<a class="btn btn-primary" href="https://wrong.example/">伪造行动</a>`,
      error: /CTA labels must match the approved action links/,
    },
  ];
  for (const mutation of mutations) {
    assert.throws(() => assertApprovedActionLinks(mutation.html), mutation.error);
  }
});
