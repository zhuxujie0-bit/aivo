import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");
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
  assert.match(head, /<link rel="icon" type="image\/png" sizes="32x32" href="\/brand\/geoveris-favicon-32\.png">/);
  assert.match(head, /<link rel="apple-touch-icon" sizes="180x180" href="\/brand\/geoveris-apple-touch-icon\.png">/);
  assert.doesNotMatch(head, /rel="icon"[^>]*geoveris-logo-black\.png/);

  assert.deepEqual(readPngMetadata("../public/brand/geoveris-favicon-32.png"), {
    width: 32,
    height: 32,
    colorType: 6,
  });
  assert.deepEqual(readPngMetadata("../public/brand/geoveris-apple-touch-icon.png"), {
    width: 180,
    height: 180,
    colorType: 6,
  });
});

test("Geoveris uses the approved light answer-coordinate visual system", () => {
  assert.match(html, /--page:\s*#f7f9fc/i);
  assert.match(html, /--ink:\s*#0b1220/i);
  assert.match(html, /--signal:\s*#2864ff/i);
  assert.match(html, /--verify:\s*#00a88f/i);
  assert.match(html, /--radius:\s*8px/i);
  assert.doesNotMatch(html, /--bg:\s*#070b16/i);
  assert.match(visibleText, /让 AI 更懂你的品牌/);
  assert.match(visibleText, /品牌 AI 可见度增长平台/);
  assert.match(visibleText, /抢占\s*AI答案\s*，占领你的\s*一方之域/);
  assert.doesNotMatch(visibleText, /从品牌知识到可信引用/);
  assert.doesNotMatch(visibleText, /让品牌进入 AI 的答案坐标系/);
});

test("hero keeps the ambient field while the core capability section owns the product surface", () => {
  const hero = html.match(/<header class="hero"[\s\S]*?<\/header>/)?.[0] ?? "";
  const capabilitiesSection = html.match(/<section class="content-section capabilities-section"[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.match(hero, /id="signal-canvas"/);
  assert.match(hero, /class="signal-stage"/);
  assert.doesNotMatch(hero, /class="[^"]*visibility-panel/);
  assert.doesNotMatch(hero, /id="visibility-chart"/);
  assert.match(capabilitiesSection, /class="[^"]*capabilities-layout/);
  assert.match(capabilitiesSection, /class="[^"]*capability-copy/);
  assert.match(capabilitiesSection, /class="[^"]*capability-visual/);
  assert.match(capabilitiesSection, /class="[^"]*visibility-panel/);
  assert.match(capabilitiesSection, /id="visibility-chart"/);
  assert.equal((capabilitiesSection.match(/class="capability"/g) ?? []).length, 6);
  for (const label of ["AI 可见度", "引用率", "推荐次数", "可信信源", "豆包", "DeepSeek", "通义千问"]) {
    assert.match(capabilitiesSection, new RegExp(label), `missing visibility surface label: ${label}`);
  }
  assert.doesNotMatch(html, /class="[^"]*(question-card|source-card|answer-card|citation-card)/);
  assert.match(visibleText, /11 个 AI 入口 · 24h 持续监测/);
});

test("hero centers the complete copy and action group", () => {
  const selectedStyles = html.match(/\/\* Selected minimal product direction \*\/([\s\S]*?)<\/style>/)?.[1] ?? "";
  assert.match(selectedStyles, /\.hero-grid\{[^}]*grid-template-columns:minmax\(0,760px\);[^}]*justify-content:center/);
  assert.match(selectedStyles, /\.hero-copy\{[^}]*align-items:center;[^}]*text-align:center/);
  assert.match(selectedStyles, /\.hero-actions\{[^}]*justify-content:center/);
  assert.match(selectedStyles, /\.hero-proof\{[^}]*justify-content:center/);
  assert.match(selectedStyles, /\.signal-stage\{[^}]*display:none/);
});

test("hero ambient field shares the centered content axis", () => {
  assert.match(html, /#signal-canvas\{[^}]*mask-image:radial-gradient\(ellipse at 50% 52%,#000 0%,rgba\(0,0,0,\.72\) 62%,rgba\(0,0,0,\.28\) 100%\)/);
  assert.match(html, /context\.lineTo\(w\*\.50\+\(x-w\*\.50\)\*\.28,0\)/);
  assert.match(html, /context\.ellipse\(w\*\.50,h\*\.52,r,r\*\.62,-\.18,0,Math\.PI\*2\)/);
});

test("core capabilities use a compact left grid beside the AI visibility visual", () => {
  const selectedStyles = html.match(/\/\* Selected minimal product direction \*\/([\s\S]*?)<\/style>/)?.[1] ?? "";
  assert.match(selectedStyles, /\.capabilities-layout\{[^}]*display:grid;[^}]*grid-template-columns:minmax\(0,\.84fr\) minmax\(520px,1\.16fr\)/);
  assert.match(selectedStyles, /\.capability-copy \.capabilities\{[^}]*grid-template-columns:repeat\(2,1fr\)/);
  assert.match(selectedStyles, /\.capability-copy \.capability\{[^}]*min-height:128px/);
  assert.match(selectedStyles, /\.capability-visual \.visibility-panel\{[^}]*position:relative;[^}]*min-height:520px/);
  assert.match(selectedStyles, /@media\(max-width:940px\)[\s\S]*\.capabilities-layout\{[^}]*grid-template-columns:1fr/);
  assert.match(selectedStyles, /@media\(max-width:720px\)[\s\S]*\.capabilities-section\{scroll-margin-top:72px\}/);
  assert.match(selectedStyles, /@media\(max-width:360px\)[\s\S]*\.capability-copy \.capabilities\{grid-template-columns:1fr\}/);
});

test("the ambient route spans the full hero while remaining separate from the visibility chart", () => {
  const hero = html.match(/<header class="hero"[\s\S]*?<\/header>/)?.[0] ?? "";
  assert.match(hero, /<header class="hero"[^>]*>\s*<canvas id="signal-canvas"/);
  assert.match(hero, /<div class="signal-stage" aria-hidden="true"><\/div>/);
  assert.match(html, /#signal-canvas\{[^}]*left:0;top:84px;[^}]*width:100%;[^}]*height:calc\(100% - 84px\)/);
  assert.match(html, /#signal-canvas\{[^}]*opacity:\.78/);
  assert.match(html, /#signal-canvas\{[^}]*mask-image:radial-gradient\(ellipse at 50% 52%/);
  assert.match(html, /context\.strokeStyle='rgba\(40,100,255,\.075\)'/);
  assert.match(html, /context\.strokeStyle='rgba\(40,100,255,\.15\)'/);
  assert.match(html, /context\.strokeStyle='rgba\(40,100,255,\.38\)'/);
  assert.match(html, /context\.fillStyle='rgba\(40,100,255,\.82\)'/);
  assert.match(html, /var ringBase=Math\.min\(w,h\)/);
  assert.match(html, /\[ringBase\*\.18,ringBase\*\.29,ringBase\*\.40\]/);
  assert.match(html, /var w=canvas\.clientWidth,h=canvas\.clientHeight/);
  assert.match(html, /@media\(max-width:940px\)[\s\S]*#signal-canvas\{display:none\}/);
});

test("ambient and visibility animations are observed independently", () => {
  assert.match(html, /var chartVisible=true/);
  assert.match(html, /if\(stageVisible\)drawField\(time\)/);
  assert.match(html, /if\(chartVisible\)drawVisibilityChart\(time\)/);
  assert.match(html, /var chartObserver=new IntersectionObserver/);
  assert.match(html, /chartObserver\.observe\(visibilityCanvas\)/);
  assert.doesNotMatch(html, /context\.shadowBlur=0;\s*\}\s*drawVisibilityChart\(time\);/);
  assert.match(html, /@media\(max-width:940px\)[\s\S]*#signal-canvas\{display:none\}/);
});

test("light UI keeps a restrained navigation and accessible motion fallbacks", () => {
  const navigation = html.match(/<ul class="nav-links">([\s\S]*?)<\/ul>/)?.[1] ?? "";
  assert.equal((navigation.match(/<li>/g) ?? []).length, 3);
  for (const label of ["工作原理", "核心能力", "方案价格"]) {
    assert.match(html, new RegExp(`>${label}<`), `missing navigation label: ${label}`);
  }
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /motionQuery\.matches/);
  assert.match(html, /@media\(max-width:\s*720px\)/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /class="nav-menu-toggle"/);
  assert.match(html, /class="mobile-journey"/);
  assert.match(html, /will-reveal/);
  assert.match(html, /stageVisible/);
  assert.match(html, /visibilitychange/);
  assert.match(html, /event\.key==='Escape'/);
  assert.doesNotMatch(html, /\.journey-band\{display:none\}/);
});

test("supporting sections reduce prose instead of shrinking it", () => {
  assert.match(visibleText, /训练 · 创作 · 发布 · 收录/);
  assert.match(visibleText, /一条自动增长路径/);
  assert.equal((html.match(/class="scene-item"/g) ?? []).length, 3);
  for (const label of ["专业服务", "企业采购", "消费决策"]) {
    assert.match(visibleText, new RegExp(label));
  }
  for (const label of ["让 AI 理解品牌", "覆盖真实提问", "持续铺设信源", "追踪曝光与推荐", "看清增长变化", "全天自动运转"]) {
    assert.match(visibleText, new RegExp(label));
  }
  assert.match(html, /\.pricing-section \.section-copy\{display:block/);
  for (const plan of ["基础版", "标准版", "旗舰版"]) {
    assert.match(html, new RegExp(`<span class="sr-only">${plan}：</span>查看完整能力`));
  }
  assert.doesNotMatch(visibleText, /适用于需要专业背书、长期内容积累和稳定获客的企业品牌/);
});

test("coming-soon actions use button semantics instead of fake links", () => {
  assert.doesNotMatch(html, /href="javascript:void\(0\)"/);
  const actions = [...html.matchAll(/<button\b([^>]*)data-coming-soon([^>]*)>/g)];
  assert.equal(actions.length, 4);
  for (const action of actions) {
    assert.match(`${action[1]}${action[2]}`, /type="button"/);
  }
});
