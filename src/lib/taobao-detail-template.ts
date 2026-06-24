// ── 天猫/淘宝 旗舰店 全行业通用「高流量·高转化」详情页 10 模块固定标准 ──────────────
//
// Winston 拍板（2026-06-24）：淘宝/天猫平台的「详情图/详情页」就用这一套 10 模块标准，
// 固定下来。浏览心理顺序不可颠倒：吸引注意力→戳中痛点→给出方案→举证价值→建立信任→
// 打消顾虑→逼单下单。10 模块（爆款统一顺序，缺一转化下滑）：
//   ① 首屏黄金KV海报  ② 痛点共鸣  ③ 核心卖点矩阵  ④ 细节特写举证  ⑤ 材质/工艺/参数
//   ⑥ 多场景种草      ⑦ 竞品对比  ⑧ 信任背书      ⑨ FAQ答疑       ⑩ 售后+催单
//
// 模块分两类渲染：
//   · IMAGE 模块（①②③④⑥⑦⑧）→ gpt-image 图生图（web-grounding 拿真实外观 + 第①张KV为锚，
//     产品全程一致；短文案 gpt-image 渲染良好，已实测）。
//   · TEXT  模块（⑤参数表 / ⑨FAQ / ⑩催单）→ 密集表格/问答/清单，改用 SVG 文字模板渲染
//     （像素级清晰、可编辑、不被 AI 文字糊化）→ route 里 sharp 转 PNG。
//
// 硬性规范（旗舰店区分 C店/拼多多，全部内置）：竖版 790 宽比例；1 套主色 + 1 套辅助色
// （滋补食品=深藏蓝 #1b2a4a 主 + 金 #b08d57 辅，暖食欲底）；无衬线轻奢黑体分 3 层级；
// 实拍质感不过度 AI 美化；促销窄幅金边、无大红爆炸贴；手机端文字清晰。
//
// 合规（src/lib/compliance-guard.ts 运行时兜底）：⑦对比只用「市面普通款」、不出现真实
// 竞品名、不恶意贬低；⑧信任只用通用服务承诺图标，绝不伪造 SGS/CMA/检测报告编号、品牌
// 授权书、销量数字、好评率、买家秀；⑤参数值只用商家提供的真实信息，缺失留「见商品信息」，
// 绝不编造数字。这些都写进了各 role 的提示词/SVG 内容。

export interface TaobaoDetailCtx {
  productName: string;
  /** web-grounding 提炼的真实外观；空=无 grounding。 */
  appearance?: string;
  isFood?: boolean;
  /** 商家提供的真实规格参数（只用真实值；缺失留占位，不编造）。 */
  specs?: { label: string; value: string }[];
  /** 商家自定义 FAQ；缺省用通用问答。 */
  faqs?: { q: string; a: string }[];
}

export type TaobaoDetailKind = "image" | "text";

export interface TaobaoDetailModule {
  index: number; // 0..9
  key: string;
  title: string;
  kind: TaobaoDetailKind;
  buildPrompt?(ctx: TaobaoDetailCtx): string; // IMAGE 模块
  buildSvg?(ctx: TaobaoDetailCtx): string; // TEXT 模块（790 宽竖版 SVG）
}

// 详情页统一竖版尺寸（790 旗舰店宽 × 切片高；SVG/出图都按此比例）。
export const DETAIL_W = 1024;
export const DETAIL_H = 1536;

// 品牌锁定调色（滋补食品：深藏蓝主 + 金辅 + 暖底；与「加拿大干海参」礼盒的藏蓝金一致）。
const C = {
  bg: "#f6f1e9",
  bgDeep: "#1b2a4a",
  main: "#1b2a4a",
  gold: "#b08d57",
  ink: "#2a2620",
  inkSoft: "#6b6258",
  line: "#e3dac9",
  panel: "#ffffff",
};
const FONT = "'Noto Sans SC','PingFang SC',sans-serif";

const keepReal = (ctx: TaobaoDetailCtx): string =>
  ctx.appearance && ctx.appearance.trim()
    ? `【产品真实外观，以此为准（来自真实图片核对）】${ctx.appearance.trim()} 严格保留其真实颜色、形状、表面质感，绝不画成该品类的刻板印象版本。`
    : `严格按「${ctx.productName}」这一具体产品的真实外观来画（产地/品种限定词决定真实样子），不要画成该品类最典型的刻板印象。`;

const HARD =
  "竖版长图（约790宽比例）。无衬线轻奢黑体、文字分大标题/小标题/说明 3 层级，配色克制（深藏蓝主+金色辅+暖食欲底），" +
  "促销只用窄幅金边、无大红爆炸贴、无极限词；实拍原生质感、不过度AI美化、细节清晰可放大、手机端文字清晰。";

// ── SVG helpers（密集文字模块）──────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function panelHeader(title: string, sub: string): string {
  return `
    <rect x="0" y="0" width="${DETAIL_W}" height="${DETAIL_H}" fill="${C.bg}"/>
    <rect x="0" y="0" width="${DETAIL_W}" height="170" fill="${C.main}"/>
    <text x="${DETAIL_W / 2}" y="92" text-anchor="middle" font-family="${FONT}" font-size="58" font-weight="800" fill="#ffffff" letter-spacing="2">${esc(title)}</text>
    <text x="${DETAIL_W / 2}" y="138" text-anchor="middle" font-family="${FONT}" font-size="26" fill="${C.gold}" letter-spacing="6">${esc(sub)}</text>`;
}

const DEFAULT_SPECS = [
  { label: "品名", value: "见商品标题" },
  { label: "规格/净含量", value: "见商品信息" },
  { label: "产地", value: "见商品信息" },
  { label: "工艺", value: "见商品信息" },
  { label: "储存方式", value: "见商品信息" },
  { label: "保质期", value: "见商品信息" },
  { label: "适用人群", value: "见商品信息" },
];
const DEFAULT_FAQS = [
  { q: "规格/份量怎么选？", a: "可按家庭人数与食用频率选择，详见规格说明或咨询客服。" },
  { q: "保质期/储存怎么弄？", a: "请按商品标注的储存方式与保质期保存，避免受潮。" },
  { q: "发货快递、多久到货？", a: "下单后尽快安排发货，时效以物流为准，偏远地区顺延。" },
  { q: "不合适可以退换吗？", a: "支持7天无理由（不影响二次销售前提下），破损/变质可坏单包赔。" },
  { q: "礼盒能否代写贺卡？", a: "如需送礼贺卡服务，请下单时备注或联系客服。" },
];
const AFTERSALE = [
  { t: "7天无理由", d: "不影响二次销售可退" },
  { t: "坏单包赔", d: "破损/变质负责到底" },
  { t: "正品保障", d: "品质层层把关" },
  { t: "顺丰冷链/包邮", d: "全程鲜度保障" },
];

export const TAOBAO_DETAIL_MODULES: TaobaoDetailModule[] = [
  {
    index: 0, key: "kv", title: "首屏黄金KV海报", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块1·首屏黄金KV海报】（3秒回答：这是什么+对我有什么好处）：全屏高清产品场景，产品视觉C位、极简低干扰高级背景、暖食欲色调，不堆LOGO无关装饰；一句核心Slogan（8字内）+ 一行痛点短句（明确指向「市面常见问题」而非自家）+ 底部窄幅金边利益横幅（如「顺丰冷链 · 坏单包赔」）。无大红爆炸贴、无满屏大字。${HARD}`,
  },
  {
    index: 1, key: "pain", title: "痛点共鸣", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块2·痛点共鸣屏】左右分栏对比：左侧灰暗弱化「市面普通/劣质款带来的麻烦」，右侧明亮主视觉「本店产品解决后的舒适状态」。只讲用户体感痛苦、不讲参数。低饱和克制。${HARD}`,
  },
  {
    index: 2, key: "selling", title: "核心卖点矩阵", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块3·核心卖点矩阵】FABE三段式：顶部大标题「数字+核心收益」（如「3重优选」「5大优势」）；中部左右分栏：左产品实拍特写、右金/深蓝细线图标+短句解释优势（材质/工艺→差异化→用户收益）。只放3-5个核心卖点、只讲体感收益、不堆专业参数、无虚假数字。${HARD}`,
  },
  {
    index: 3, key: "detail", title: "细节特写举证", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块4·细节特写举证】：放大产品核心优势部位（真实纹理/材质/结构/做工），可加细线标注说明真实特征；柔光均匀、无阴影遮挡细节，浅纯色背景突出产品本身，清晰可放大、眼见为实。${HARD}`,
  },
  {
    index: 4, key: "specs", title: "材质/工艺/规格参数", kind: "text",
    buildSvg: (ctx) => {
      const specs = ctx.specs?.length ? ctx.specs : DEFAULT_SPECS;
      const rowH = 96, top = 320;
      const rows = specs.slice(0, 8).map((s, i) => {
        const y = top + i * rowH;
        return `
        <rect x="90" y="${y}" width="844" height="${rowH - 14}" rx="14" fill="${i % 2 ? "#fffdf8" : C.panel}" stroke="${C.line}"/>
        <text x="130" y="${y + 52}" font-family="${FONT}" font-size="32" font-weight="700" fill="${C.main}">${esc(s.label)}</text>
        <text x="470" y="${y + 52}" font-family="${FONT}" font-size="30" fill="${C.ink}">${esc(s.value)}</text>`;
      }).join("");
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
        ${panelHeader("规格参数", "理性说服 · 一目了然")}
        <text x="120" y="250" font-family="${FONT}" font-size="28" fill="${C.gold}">● 参数仅展示商家提供的真实信息，缺失项请见商品页或咨询客服</text>
        ${rows}</svg>`;
    },
  },
  {
    index: 5, key: "scene", title: "多场景种草", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块6·多场景种草屏】：上半部分日常自用场景（真实居家/使用画面，让买家代入），下半部分节日送礼场景（高级礼盒套装）。暖色高级、覆盖自用+送礼两类人群。${HARD}`,
  },
  {
    index: 6, key: "compare", title: "竞品对比", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块7·竞品对比屏】表格可视化：本店产品高亮主色 vs「市面普通款」浅灰弱化，维度=原料/工艺/耐用或泡发/售后。客观陈列差异，绝不出现真实竞品名、不恶意贬低、不写虚假数字。${HARD}`,
  },
  {
    index: 7, key: "trust", title: "信任背书", kind: "image",
    buildPrompt: (ctx) => `${keepReal(ctx)} 重新摆拍为天猫详情页【模块8·信任背书屏】：干净整齐排版，中央产品，四周金/深蓝细线「服务承诺」图标+短标签：「顺丰冷链/包邮」「7天无理由」「坏单包赔」「原产地直采」，可含一个通用「品质检测」图标。★绝不出现任何具体认证编号、SGS/CMA/检测报告编号、品牌授权书、销量数字、好评率、买家秀截图（须商家真实资料才能放）。低饱和精致。${HARD}`,
  },
  {
    index: 8, key: "faq", title: "FAQ答疑", kind: "text",
    buildSvg: (ctx) => {
      const faqs = ctx.faqs?.length ? ctx.faqs : DEFAULT_FAQS;
      const blockH = 200, top = 300;
      const blocks = faqs.slice(0, 5).map((f, i) => {
        const y = top + i * blockH;
        return `
        <circle cx="130" cy="${y + 30}" r="26" fill="${C.main}"/>
        <text x="130" y="${y + 40}" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="800" fill="#fff">Q</text>
        <text x="180" y="${y + 40}" font-family="${FONT}" font-size="34" font-weight="700" fill="${C.main}">${esc(f.q)}</text>
        <text x="130" y="${y + 96}" font-family="${FONT}" font-size="28" font-weight="800" fill="${C.gold}">A</text>
        <text x="180" y="${y + 96}" font-family="${FONT}" font-size="28" fill="${C.ink}">${esc(f.a.length > 26 ? f.a.slice(0, 26) : f.a)}</text>
        ${f.a.length > 26 ? `<text x="180" y="${y + 134}" font-family="${FONT}" font-size="28" fill="${C.ink}">${esc(f.a.slice(26, 52))}</text>` : ""}
        <line x1="120" y1="${y + 162}" x2="904" y2="${y + 162}" stroke="${C.line}"/>`;
      }).join("");
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
        ${panelHeader("常见问题", "提前答疑 · 安心购买")}
        ${blocks}</svg>`;
    },
  },
  {
    index: 9, key: "aftersale", title: "售后保障+催单", kind: "text",
    buildSvg: () => {
      const cardH = 230, top = 300;
      const cards = AFTERSALE.map((s, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        const x = 90 + col * 430, y = top + row * (cardH + 30);
        return `
        <rect x="${x}" y="${y}" width="404" height="${cardH}" rx="20" fill="${C.panel}" stroke="${C.line}"/>
        <circle cx="${x + 70}" cy="${y + 80}" r="40" fill="${C.bgDeep}"/>
        <text x="${x + 70}" y="${y + 92}" text-anchor="middle" font-family="${FONT}" font-size="34" fill="${C.gold}">✓</text>
        <text x="${x + 140}" y="${y + 78}" font-family="${FONT}" font-size="36" font-weight="800" fill="${C.main}">${esc(s.t)}</text>
        <text x="${x + 140}" y="${y + 128}" font-family="${FONT}" font-size="26" fill="${C.inkSoft}">${esc(s.d)}</text>`;
      }).join("");
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DETAIL_W} ${DETAIL_H}">
        ${panelHeader("售后保障", "放心购买 · 立即下单")}
        ${cards}
        <rect x="90" y="${top + 2 * (cardH + 30) + 20}" width="844" height="150" rx="24" fill="${C.bgDeep}"/>
        <text x="${DETAIL_W / 2}" y="${top + 2 * (cardH + 30) + 95}" text-anchor="middle" font-family="${FONT}" font-size="46" font-weight="800" fill="#fff">现货充足 · 下单即发</text>
        <text x="${DETAIL_W / 2}" y="${top + 2 * (cardH + 30) + 142}" text-anchor="middle" font-family="${FONT}" font-size="26" fill="${C.gold}">放心选购 · 品质看得见</text>
      </svg>`;
    },
  },
];
