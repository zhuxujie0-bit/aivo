// ── 国际电商平台 · 共享提示词助手 & 英文文字模块 ──────────────────────────────────
//
// 与国内共用同一套引擎 + 类型(见 ./_shared.ts),但国际平台有三点结构差异,全部隔离在本文件:
//   1. 语言:画面文案为英文(社交平台可中英);
//   2. 提示词结构「反转」修复(2026-06-24 实测):图生图角色把「新建场景/加标注」放最前、
//      把「保留产品」降级成一句尾随的 keepIdentityIntl —— 否则模型读到「严格保留、只改背景」
//      会直接躺平、整张不动(锚在干净白底上尤甚)。此修复只用于国际配置,国内 keepReal 不动。
//   3. 货架平台白底为第1张(whiteBgFirst);Instagram 禁白底、竖版、主图=合成 hero。
//
// 用法约定:role[0]/详情module[0] 是 text-to-image 锚图 → 用 ground 前置;其余 edit 角色
// → 用 keepIdentity 尾随。各平台 configs-intl.ts 里用 ANCHOR()/EDIT() 两个组合器拼。

import { DETAIL_W, DETAIL_H, type PlatformCtx, type PlatformPalette } from "./_shared";

// Latin 优先、回退 Noto Sans SC(生产 Linux 经 fonts-noto-cjk 提供,保证渲染)。
const FONT = "'Helvetica Neue','Arial','Noto Sans SC',sans-serif";

// ── 锚图 grounding(role[0] / module[0] 文生图,前置)──────────────────────────────
export function groundIntl(ctx: PlatformCtx): string {
  return ctx.appearance && ctx.appearance.trim()
    ? `[Real product appearance — authoritative, verified from real photos] ${ctx.appearance.trim()} Reproduce its true color, shape, material and proportions exactly; never draw a stereotyped version of the category.`
    : `Render the real, specific appearance of "${ctx.productName}" (origin / variety / model qualifiers define its true look); do not draw the category's generic stereotype.`;
}

// ── 产品一致性(edit 角色,尾随)= 本次修复的核心 ──────────────────────────────────
export function keepIdentityIntl(ctx: PlatformCtx): string {
  return `Keep the product itself IDENTICAL to the reference image (same "${ctx.productName}": same color, shape, material, proportions, logo); build only the rest of the frame as instructed above — do not redraw or restyle the product.`;
}

// ── 英文合规硬规则(所有国际平台所有模块拼上)。tone 由各平台传入。 ──────────────────
export function hardRulesIntl(tone: string, textLang = "English"): string {
  return (
    `${tone} ` +
    `All visible text/copy rendered in the image must be in ${textLang}; do not use English unless the target language is English. ` +
    "Real product photography, native un-over-retouched texture, sharp zoomable detail, mobile-readable. " +
    "★Compliance: represent the product exactly as actually shipped (no fake accessories, props, colors, or quantities); " +
    "compare only against a generic ordinary product — never name or show a real competitor brand; " +
    "never fabricate certifications (FDA/CE/SGS/medical-grade), awards, ratings, review counts, sales numbers, before/after, or buyer photos; " +
    "no absolute claims (Best / No.1 / 100% / Guaranteed); any price, size, capacity or weight figure must come from real data or be left blank; " +
    "no off-platform links, QR codes, phone numbers, or contact info."
  );
}

// ── 英文 SVG 文字模块(参数 / FAQ / 售后保障),按平台配色,像素级清晰 ────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// 英文按宽度折行(粗略按字符数;标题列/正文列分别给上限)。
function wrap(s: string, max: number): string[] {
  const words = s.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max && cur) { lines.push(cur); cur = w; }
    else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

function header(title: string, sub: string, pal: PlatformPalette): string {
  return `
    <rect x="0" y="0" width="${DETAIL_W}" height="${DETAIL_H}" fill="${pal.bg}"/>
    <rect x="0" y="0" width="${DETAIL_W}" height="170" fill="${pal.main}"/>
    <text x="${DETAIL_W / 2}" y="92" text-anchor="middle" font-family="${FONT}" font-size="54" font-weight="800" fill="#ffffff" letter-spacing="3">${esc(title)}</text>
    <text x="${DETAIL_W / 2}" y="138" text-anchor="middle" font-family="${FONT}" font-size="24" fill="${pal.accent}" letter-spacing="5">${esc(sub)}</text>`;
}

const DEFAULT_SPECS_EN = [
  { label: "Product", value: "See listing title" },
  { label: "Material", value: "See listing" },
  { label: "Size / Dimensions", value: "See listing" },
  { label: "Capacity / Weight", value: "See listing" },
  { label: "Color / Variant", value: "See options" },
  { label: "Package Includes", value: "See description" },
];
const DEFAULT_FAQS_EN = [
  { q: "How do I choose the right size / variant?", a: "Check the size chart and options, or message us before ordering." },
  { q: "How fast do you ship and deliver?", a: "Dispatched promptly after ordering; delivery time depends on the carrier." },
  { q: "Can I return or exchange if it doesn't fit?", a: "Returns accepted within the policy window if unused and resellable." },
  { q: "Is there after-sales support?", a: "Quality issues and damage on arrival are covered — see the policy." },
];
const TRUST_EN = [
  { t: "Fast Dispatch", d: "Ships out quickly" },
  { t: "Quality Checked", d: "Checked before ship" },
  { t: "Easy Returns", d: "Hassle-free returns" },
  { t: "Damage Covered", d: "Broken-on-arrival" },
];

const DEFAULT_SPECS_KO = [
  { label: "제품명", value: "상품명을 확인하세요" },
  { label: "소재", value: "상품 정보를 확인하세요" },
  { label: "크기 / 규격", value: "상품 정보를 확인하세요" },
  { label: "용량 / 무게", value: "상품 정보를 확인하세요" },
  { label: "색상 / 옵션", value: "옵션을 확인하세요" },
  { label: "구성품", value: "상세 설명을 확인하세요" },
];
const DEFAULT_FAQS_KO = [
  { q: "사이즈 / 옵션은 어떻게 선택하나요?", a: "사이즈표와 옵션을 확인한 뒤 주문해 주세요." },
  { q: "배송은 얼마나 걸리나요?", a: "주문 후 빠르게 발송되며 배송 기간은 운송사에 따라 달라집니다." },
  { q: "맞지 않으면 반품이나 교환이 가능한가요?", a: "미사용 및 재판매 가능한 상태라면 정책에 따라 가능합니다." },
  { q: "A/S 지원이 있나요?", a: "품질 문제나 배송 중 파손은 정책에 따라 지원됩니다." },
];
const TRUST_KO = [
  { t: "빠른 발송", d: "신속하게 출고" },
  { t: "품질 확인", d: "발송 전 검수" },
  { t: "간편 반품", d: "정책에 따른 반품" },
  { t: "파손 지원", d: "도착 시 파손 대응" },
];

const isKorean = (ctx: PlatformCtx) => /Korean|한국어/.test(ctx.textLangLabel || "");

export function svgSpecsEN(ctx: PlatformCtx, pal: PlatformPalette): string {
  const ko = isKorean(ctx);
  const specs = ctx.specs?.length ? ctx.specs : ko ? DEFAULT_SPECS_KO : DEFAULT_SPECS_EN;
  const rowH = 96, top = 320;
  const rows = specs.slice(0, 8).map((s, i) => {
    const y = top + i * rowH;
    return `
      <rect x="90" y="${y}" width="844" height="${rowH - 14}" rx="14" fill="${i % 2 ? pal.bg : pal.panel}" stroke="${pal.line}"/>
      <text x="130" y="${y + 52}" font-family="${FONT}" font-size="30" font-weight="700" fill="${pal.main}">${esc(s.label)}</text>
      <text x="500" y="${y + 52}" font-family="${FONT}" font-size="28" fill="${pal.ink}">${esc(s.value)}</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
    ${header(ko ? "제품 사양" : "SPECIFICATIONS", ko ? "구매 전 확인할 핵심 정보" : "Clear facts · know before you buy", pal)}
    <text x="120" y="248" font-family="${FONT}" font-size="24" fill="${pal.accent}">${ko ? "● 실제 판매자가 제공한 정보만 표시됩니다. 누락 항목은 상품 페이지를 확인하세요." : "● Only real seller-provided info is shown; missing fields: see listing or ask."}</text>
    ${rows}</svg>`;
}

export function svgFaqEN(ctx: PlatformCtx, pal: PlatformPalette): string {
  const ko = isKorean(ctx);
  const faqs = ctx.faqs?.length ? ctx.faqs : ko ? DEFAULT_FAQS_KO : DEFAULT_FAQS_EN;
  const blockH = 218, top = 286;
  const blocks = faqs.slice(0, 4).map((f, i) => {
    const y = top + i * blockH;
    const aLines = wrap(f.a, 44).slice(0, 2);
    const qLines = wrap(f.q, 40).slice(0, 1);
    const aTexts = aLines.map((ln, j) => `<text x="180" y="${y + 96 + j * 40}" font-family="${FONT}" font-size="27" fill="${pal.ink}">${esc(ln)}</text>`).join("");
    return `
      <circle cx="130" cy="${y + 30}" r="26" fill="${pal.main}"/>
      <text x="130" y="${y + 40}" text-anchor="middle" font-family="${FONT}" font-size="28" font-weight="800" fill="#fff">Q</text>
      <text x="180" y="${y + 40}" font-family="${FONT}" font-size="31" font-weight="700" fill="${pal.main}">${esc(qLines[0] ?? f.q)}</text>
      <text x="130" y="${y + 96}" font-family="${FONT}" font-size="27" font-weight="800" fill="${pal.accent}">A</text>
      ${aTexts}
      <line x1="120" y1="${y + 178}" x2="904" y2="${y + 178}" stroke="${pal.line}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
    ${header(ko ? "자주 묻는 질문" : "FAQ", ko ? "미리 확인하고 안심 구매" : "Answered upfront · buy with confidence", pal)}
    ${blocks}</svg>`;
}

export function svgTrustEN(_ctx: PlatformCtx, pal: PlatformPalette): string {
  const ko = isKorean(_ctx);
  const trustItems = ko ? TRUST_KO : TRUST_EN;
  const cardH = 230, top = 300;
  const cards = trustItems.map((s, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 90 + col * 430, y = top + row * (cardH + 30);
    return `
      <rect x="${x}" y="${y}" width="404" height="${cardH}" rx="20" fill="${pal.panel}" stroke="${pal.line}"/>
      <circle cx="${x + 70}" cy="${y + 80}" r="40" fill="${pal.main}"/>
      <text x="${x + 70}" y="${y + 92}" text-anchor="middle" font-family="${FONT}" font-size="34" fill="${pal.accent}">✓</text>
      <text x="${x + 128}" y="${y + 74}" font-family="${FONT}" font-size="31" font-weight="800" fill="${pal.main}">${esc(s.t)}</text>
      <text x="${x + 128}" y="${y + 120}" font-family="${FONT}" font-size="22" fill="${pal.inkSoft}">${esc(s.d)}</text>`;
  }).join("");
  const by = top + 2 * (cardH + 30) + 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
    ${header(ko ? "믿고 구매하는 이유" : "WHY BUY FROM US", ko ? "안심하고 주문하세요" : "Shop with peace of mind", pal)}
    ${cards}
    <rect x="90" y="${by}" width="844" height="150" rx="24" fill="${pal.main}"/>
    <text x="${DETAIL_W / 2}" y="${by + 70}" text-anchor="middle" font-family="${FONT}" font-size="42" font-weight="800" fill="#fff">${ko ? "재고 보유 · 빠른 발송" : "In Stock · Ships Today"}</text>
    <text x="${DETAIL_W / 2}" y="${by + 116}" text-anchor="middle" font-family="${FONT}" font-size="24" fill="${pal.accent}">${ko ? "눈으로 확인하는 품질 · 안심 주문" : "Quality you can see · Order with confidence"}</text>
  </svg>`;
}
