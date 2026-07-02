// ── 电商平台模板引擎 · 共享类型 & 助手 ────────────────────────────────────────────
//
// 配置驱动:一套引擎 + 每个平台一份配置(主图角色 + 详情模块 + 配色调性 + 硬规则)。
// 实测验证(2026-06-24,淘宝/京东/拼多多/小红书/抖音/1688 主图+详情图各跑过):同一引擎、
// 不同平台配置 → 产出明显区分、符合平台规则、合规的图。加平台 = 加一份配置,不写引擎。
//
// 图像模块 → gpt-image 图生图/grounding;密集文字模块(参数/FAQ/售后)→ SVG 文字模板
// → sharp PNG(像素级清晰)。合规内置:对比用「市面普通款」不点名竞品;信任只用通用服务
// 图标、不伪造认证/销量/买家秀;参数/价格/MOQ/产能等数字无真实数据就留空,绝不编造。

// ── 主图 / 详情图 上下文 ────────────────────────────────────────────────────────
export interface PlatformCtx {
  productName: string;
  /** web-grounding 提炼的真实外观;空=无 grounding。 */
  appearance?: string;
  isFood?: boolean;
  /** 第1张主图可选钩子(产地/材质 | 服务 | 轻促销)。 */
  hook?: string;
  /** Visible copy language inside international platform images/SVG text modules. */
  textLangLabel?: string;
  /** 商家提供的真实规格(只用真实值;缺失留占位,绝不编造)。 */
  specs?: { label: string; value: string }[];
  faqs?: { q: string; a: string }[];
}

export interface PlatformMainRole {
  index: number;
  key: string;
  title: string;
  whiteBackground: boolean;
  buildPrompt(ctx: PlatformCtx): string;
}

export type PlatformDetailKind = "image" | "text";
export interface PlatformDetailModule {
  index: number;
  key: string;
  title: string;
  kind: PlatformDetailKind;
  buildPrompt?(ctx: PlatformCtx): string; // image
  buildSvg?(ctx: PlatformCtx, pal: PlatformPalette): string; // text
}

/** 每平台 1 主色 + 1 辅色 + 底色 + 墨色,用于详情文字模块 SVG。 */
export interface PlatformPalette {
  bg: string;
  panel: string;
  main: string;
  accent: string;
  ink: string;
  inkSoft: string;
  line: string;
}

export interface PlatformConfig {
  id: string;
  /** 平台名 + 别名(淘宝/天猫;1688/阿里巴巴…)。 */
  aliases: string[];
  /** 主图尺寸(多数 1:1;部分长图竖版)。 */
  mainSize: "1024x1024" | "1024x1536";
  detailSize: "1024x1536";
  /** true=白底图是主图第1张(京东),false=最后一张(其它)。 */
  whiteBgFirst: boolean;
  palette: PlatformPalette;
  mainRoles: PlatformMainRole[];
  detailModules: PlatformDetailModule[];
}

// ── 共享提示词助手 ──────────────────────────────────────────────────────────────
export const DETAIL_W = 1024;
export const DETAIL_H = 1536;
const FONT = "'Noto Sans SC','PingFang SC',sans-serif";

/** 反幻觉:web-grounding 命中则锚定真实外观,否则按产品名真实样子(不画刻板印象)。 */
export function keepReal(ctx: PlatformCtx): string {
  return ctx.appearance && ctx.appearance.trim()
    ? `【产品真实外观,以此为准(来自真实图片核对)】${ctx.appearance.trim()} 严格保留其真实颜色、形状、表面质感,绝不画成该品类的刻板印象版本。`
    : `严格按「${ctx.productName}」这一具体产品的真实外观来画(产地/品种限定词决定真实样子),不要画成该品类最典型的刻板印象。`;
}

/** 合规硬规则(所有平台所有模块都拼上)。`tone` 由各平台传入(克制/低价/文艺…)。 */
export function hardRules(tone: string): string {
  return (
    `${tone} ` +
    "实拍原生质感、不过度AI美化、细节清晰可放大、手机端文字清晰。" +
    "★合规铁律:对比只用「市面普通款」不出现真实竞品名、不恶意贬低;信任只用通用服务承诺图标," +
    "绝不伪造认证编号/SGS/CMA/检测报告/品牌授权书/销量/好评率/买家秀;价格、到手价、MOQ起订量、" +
    "产能、箱规、尺寸重量等任何具体数字,无商家真实数据就留空或不显示,绝不编造。"
  );
}

// ── 共享 SVG 文字模块渲染(参数表 / FAQ / 售后催单),按平台配色 ──────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function header(title: string, sub: string, pal: PlatformPalette): string {
  return `
    <rect x="0" y="0" width="${DETAIL_W}" height="${DETAIL_H}" fill="${pal.bg}"/>
    <rect x="0" y="0" width="${DETAIL_W}" height="170" fill="${pal.main}"/>
    <text x="${DETAIL_W / 2}" y="92" text-anchor="middle" font-family="${FONT}" font-size="58" font-weight="800" fill="#ffffff" letter-spacing="2">${esc(title)}</text>
    <text x="${DETAIL_W / 2}" y="138" text-anchor="middle" font-family="${FONT}" font-size="26" fill="${pal.accent}" letter-spacing="6">${esc(sub)}</text>`;
}

const DEFAULT_SPECS = [
  { label: "品名", value: "见商品标题" },
  { label: "规格/净含量", value: "见商品信息" },
  { label: "产地", value: "见商品信息" },
  { label: "工艺/材质", value: "见商品信息" },
  { label: "适用人群", value: "见商品信息" },
];
const DEFAULT_FAQS = [
  { q: "规格/份量怎么选?", a: "可按需求选择,详见规格说明或咨询客服。" },
  { q: "发货快递、多久到货?", a: "下单后尽快安排发货,时效以物流为准。" },
  { q: "不合适可以退换吗?", a: "支持7天无理由(不影响二次销售前提下)。" },
  { q: "有售后保障吗?", a: "破损/质量问题包赔,详见售后政策。" },
];
const AFTERSALE = [
  { t: "7天无理由", d: "不影响二次销售可退" },
  { t: "坏单包赔", d: "破损/质量问题负责到底" },
  { t: "正品保障", d: "品质层层把关" },
  { t: "包邮/快速发货", d: "下单尽快安排" },
];

export function svgSpecs(ctx: PlatformCtx, pal: PlatformPalette): string {
  const specs = ctx.specs?.length ? ctx.specs : DEFAULT_SPECS;
  const rowH = 96, top = 320;
  const rows = specs.slice(0, 8).map((s, i) => {
    const y = top + i * rowH;
    return `
      <rect x="90" y="${y}" width="844" height="${rowH - 14}" rx="14" fill="${i % 2 ? pal.bg : pal.panel}" stroke="${pal.line}"/>
      <text x="130" y="${y + 52}" font-family="${FONT}" font-size="32" font-weight="700" fill="${pal.main}">${esc(s.label)}</text>
      <text x="470" y="${y + 52}" font-family="${FONT}" font-size="30" fill="${pal.ink}">${esc(s.value)}</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
    ${header("规格参数", "理性说服 · 一目了然", pal)}
    <text x="120" y="250" font-family="${FONT}" font-size="26" fill="${pal.accent}">● 参数仅展示商家提供的真实信息,缺失项请见商品页或咨询客服</text>
    ${rows}</svg>`;
}

export function svgFaq(ctx: PlatformCtx, pal: PlatformPalette): string {
  const faqs = ctx.faqs?.length ? ctx.faqs : DEFAULT_FAQS;
  const blockH = 200, top = 300;
  const blocks = faqs.slice(0, 5).map((f, i) => {
    const y = top + i * blockH;
    const a = f.a.length > 26 ? f.a.slice(0, 26) : f.a;
    const a2 = f.a.length > 26 ? f.a.slice(26, 52) : "";
    return `
      <circle cx="130" cy="${y + 30}" r="26" fill="${pal.main}"/>
      <text x="130" y="${y + 40}" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="800" fill="#fff">Q</text>
      <text x="180" y="${y + 40}" font-family="${FONT}" font-size="34" font-weight="700" fill="${pal.main}">${esc(f.q)}</text>
      <text x="130" y="${y + 96}" font-family="${FONT}" font-size="28" font-weight="800" fill="${pal.accent}">A</text>
      <text x="180" y="${y + 96}" font-family="${FONT}" font-size="28" fill="${pal.ink}">${esc(a)}</text>
      ${a2 ? `<text x="180" y="${y + 134}" font-family="${FONT}" font-size="28" fill="${pal.ink}">${esc(a2)}</text>` : ""}
      <line x1="120" y1="${y + 162}" x2="904" y2="${y + 162}" stroke="${pal.line}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
    ${header("常见问题", "提前答疑 · 安心购买", pal)}
    ${blocks}</svg>`;
}

export function svgAftersale(_ctx: PlatformCtx, pal: PlatformPalette): string {
  const cardH = 230, top = 300;
  const cards = AFTERSALE.map((s, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 90 + col * 430, y = top + row * (cardH + 30);
    return `
      <rect x="${x}" y="${y}" width="404" height="${cardH}" rx="20" fill="${pal.panel}" stroke="${pal.line}"/>
      <circle cx="${x + 70}" cy="${y + 80}" r="40" fill="${pal.main}"/>
      <text x="${x + 70}" y="${y + 92}" text-anchor="middle" font-family="${FONT}" font-size="34" fill="${pal.accent}">✓</text>
      <text x="${x + 140}" y="${y + 78}" font-family="${FONT}" font-size="36" font-weight="800" fill="${pal.main}">${esc(s.t)}</text>
      <text x="${x + 140}" y="${y + 128}" font-family="${FONT}" font-size="26" fill="${pal.inkSoft}">${esc(s.d)}</text>`;
  }).join("");
  const by = top + 2 * (cardH + 30) + 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
    ${header("售后保障", "放心购买 · 立即下单", pal)}
    ${cards}
    <rect x="90" y="${by}" width="844" height="150" rx="24" fill="${pal.main}"/>
    <text x="${DETAIL_W / 2}" y="${by + 75}" text-anchor="middle" font-family="${FONT}" font-size="46" font-weight="800" fill="#fff">现货充足 · 下单即发</text>
    <text x="${DETAIL_W / 2}" y="${by + 122}" text-anchor="middle" font-family="${FONT}" font-size="26" fill="${pal.accent}">放心选购 · 品质看得见</text>
  </svg>`;
}
