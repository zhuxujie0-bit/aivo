import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");
const compact = html.replace(/\s+/g, "");
const visibleText = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

function readPngMetadata(relativePath) {
  const png = readFileSync(new URL(relativePath, import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colorType: png[25],
  };
}

test("browser tab uses the standalone Geoveris mark", () => {
  const head = html.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? "";
  assert.match(head, /href="assets\/brand\/geoveris-favicon-32\.png"/);
  assert.match(head, /href="assets\/brand\/geoveris-apple-touch-icon\.png"/);
  assert.doesNotMatch(head, /rel="icon"[^>]*geoveris-logo-black\.png/);
  assert.deepEqual(readPngMetadata("../public/assets/brand/geoveris-favicon-32.png"), {
    width: 32,
    height: 32,
    colorType: 6,
  });
  assert.deepEqual(readPngMetadata("../public/assets/brand/geoveris-apple-touch-icon.png"), {
    width: 180,
    height: 180,
    colorType: 6,
  });
});

test("Geoveris uses the approved light visibility-growth visual system", () => {
  assert.match(html, /--page:\s*#f6f8fe/i);
  assert.match(html, /--ink:\s*#101732/i);
  assert.match(html, /--signal:\s*#5b5bf0/i);
  assert.match(html, /--verify:\s*#00a88f/i);
  assert.match(html, /--radius:\s*14px/i);
  assert.doesNotMatch(html, /--bg:\s*#070b16/i);
  assert.match(visibleText, /当客户问 AI"哪家好"/);
  assert.match(visibleText, /让答案里有你/);
  assert.match(visibleText, /品牌 AI 可见度增长平台/);
});

test("hero keeps the ambient field while capabilities own the product surface", () => {
  const hero = html.match(/<header class="hero"[\s\S]*?<\/header>/)?.[0] ?? "";
  const capabilities = html.match(/<section class="content-section capabilities-section"[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.match(hero, /class="hero-bg-aurora"/);
  assert.match(hero, /id="signal-canvas"/);
  assert.doesNotMatch(hero, /id="visibility-chart"/);
  assert.match(capabilities, /class="wrap capabilities-layout"/);
  assert.match(capabilities, /class="capability-copy reveal"/);
  assert.match(capabilities, /class="capability-visual reveal"/);
  assert.match(capabilities, /class="visibility-panel"/);
  assert.match(capabilities, /id="visibility-chart"/);
  assert.equal((capabilities.match(/class="capability"/g) ?? []).length, 6);
  for (const label of ["AI 可见度", "引用率", "推荐次数", "可信信源", "豆包", "DeepSeek", "通义千问"]) {
    assert.match(capabilities, new RegExp(label), `missing visibility surface label: ${label}`);
  }
  assert.match(visibleText, /11\+ 主流 AI 入口 · 24h 持续监测/);
});

test("hero centers the complete copy and action group", () => {
  assert.match(html, /<div class="wrap hero-grid">\s*<div class="hero-copy">/);
  assert.match(compact, /\.hero-copy\{[^}]*align-items:center;[^}]*text-align:center/);
  assert.match(compact, /\.hero-actions\{[^}]*justify-content:center/);
  assert.match(compact, /\.hero-proof\{[^}]*justify-content:center/);
  assert.doesNotMatch(html, /class="signal-stage"/);
});

test("hero ambient field shares the centered content axis", () => {
  assert.match(compact, /#signal-canvas\{[^}]*mask-image:radial-gradient\(ellipseat50%52%,#0000%,rgba\(0,0,0,.72\)62%,rgba\(0,0,0,.28\)100%\)/);
  assert.match(compact, /context\.lineTo\(w\*.50\+\(x-w\*.50\)\*.28,0\)/);
  assert.match(compact, /context\.ellipse\(w\*.50,h\*.52,r,r\*.62,-\.18,0,Math\.PI\*2\)/);
});

test("core capabilities use a compact grid beside the AI visibility visual", () => {
  assert.match(compact, /\.capabilities-layout\{[^}]*grid-template-columns:minmax\(0,.84fr\)minmax\(520px,1.16fr\)/);
  assert.match(compact, /\.capability-copy\.capabilities\{[^}]*grid-template-columns:repeat\(2,1fr\)/);
  assert.match(compact, /\.capability-copy\.capability\{[^}]*min-height:128px/);
  assert.match(compact, /\.visibility-panel\{[^}]*position:relative;[^}]*min-height:520px/);
  assert.match(compact, /@media\(max-width:940px\)[\s\S]*?\.capabilities-layout\{grid-template-columns:1fr/);
  assert.match(compact, /@media\(max-width:360px\)[\s\S]*?\.capability-copy\.capabilities\{grid-template-columns:1fr/);
});

test("the ambient route spans the full hero and remains separate from the chart", () => {
  assert.match(compact, /#signal-canvas\{[^}]*left:0;top:84px;[^}]*width:100%;height:calc\(100%-84px\)/);
  assert.match(compact, /#signal-canvas\{[^}]*opacity:.62/);
  for (const alpha of [".075", ".15", ".38"]) {
    assert.match(compact, new RegExp(`context\\.strokeStyle='rgba\\(99,102,241,\\${alpha}\\)'`));
  }
  assert.match(compact, /context\.fillStyle='rgba\(99,102,241,.82\)'/);
  assert.match(compact, /varringBase=Math\.min\(w,h\)/);
  assert.match(compact, /\[ringBase\*.18,ringBase\*.29,ringBase\*.40\]/);
  assert.match(compact, /#signal-canvas\{display:none;\}/);
});

test("ambient and visibility animations are observed independently", () => {
  assert.match(compact, /varchartVisible=true/);
  assert.match(compact, /if\(stageVisible\)drawField\(time\)/);
  assert.match(compact, /if\(chartVisible\)drawVisibilityChart\(time\)/);
  assert.match(compact, /varchartObserver=newIntersectionObserver/);
  assert.match(compact, /chartObserver\.observe\(visibilityCanvas\)/);
});

test("light UI keeps restrained navigation and accessible motion fallbacks", () => {
  const navigation = html.match(/<ul class="nav-links">([\s\S]*?)<\/ul>/)?.[1] ?? "";
  assert.equal((navigation.match(/<li>/g) ?? []).length, 3);
  for (const label of ["实施方法", "核心能力", "方案价格"]) {
    assert.match(navigation, new RegExp(`>${label}<`), `missing navigation label: ${label}`);
  }
  assert.match(navigation, /href="#method">实施方法</);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /motionQuery\.matches/);
  assert.match(html, /@media \(max-width:\s*720px\)/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /class="nav-menu-toggle"/);
  assert.match(html, /class="mobile-nav-panel"/);
  assert.match(html, /section\[id\]\s*\{\s*scroll-margin-top:\s*160px/);
  assert.doesNotMatch(html, /class="journey-band"/);
  assert.match(html, /stageVisible/);
  assert.match(html, /visibilitychange/);
  assert.match(html, /event\.key === 'Escape'/);
});

test("supporting sections preserve concise, scannable content", () => {
  const method = html.match(/<section class="content-section service-section" id="method">([\s\S]*?)<\/section>/)?.[1] ?? "";
  assert.match(method, /五步建立可持续的企业 GEO 资产/);
  assert.equal((method.match(/class="method-step"/g) ?? []).length, 5);
  for (const step of ["立身份", "建资产", "布信源", "发全域", "盯数据"]) {
    assert.match(method, new RegExp(`<h3>${step}</h3>`));
  }
  assert.equal((html.match(/class="pain-solution"/g) ?? []).length, 3);
  for (const label of ["让 AI 理解品牌", "覆盖真实提问", "持续铺设信源", "追踪曝光与推荐", "看清增长变化", "全天自动运转"]) {
    assert.match(visibleText, new RegExp(label));
  }
  for (const plan of ["基础版", "标准版", "旗舰版", "特殊行业"]) {
    assert.match(html, new RegExp(`<span class="sr-only">${plan}：</span>查看完整能力`));
  }
});

test("diagnosis actions use accessible QR dialog semantics", () => {
  assert.doesNotMatch(html, /href="javascript:void\(0\)"/);
  assert.equal((html.match(/onclick="openQrModal\(\); return false;"/g) ?? []).length, 2);
  assert.match(html, /id="qr-modal" role="dialog" aria-modal="true"/);
  assert.match(html, /aria-label="关闭弹窗" onclick="closeQrModal\(\)"/);
  assert.match(html, /if \(event\.key === 'Escape' && modal\.classList\.contains\('open'\)\)/);
});
