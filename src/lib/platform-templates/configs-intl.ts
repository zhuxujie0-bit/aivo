// ── 国际 7 大电商/社交平台配置 ──────────────────────────────────────────────────
// 数据来源:用户的 电商平台SOP/照片生成SOP/<平台>/{产品主图,详情图}.md(7 平台)。
// 与国内共用引擎/类型,差异隔离在 ./_intl_shared.ts:英文文案 + 提示词结构反转修复
// (EDIT 角色把「新建场景/加标注」前置、产品一致性尾随)+ 货架白底首图 / IG 禁白底竖版。
//
// 平台分两类:
//   货架(白底首图·英文·1:1):Amazon / eBay / Shopee / Temu / TikTok Shop
//   社交(无白底强制·生活方式):TikTok(白底可选·1:1)、Instagram(禁白底·4:5·hero·无密集文字模块)

import {
  type PlatformConfig, type PlatformCtx, type PlatformPalette, type PlatformDetailModule,
} from "./_shared";
import {
  groundIntl, keepIdentityIntl, hardRulesIntl, svgSpecsEN, svgFaqEN, svgTrustEN,
} from "./_intl_shared";

const copyLang = (c: PlatformCtx) => c.textLangLabel || "English";
const localizedExamples = (c: PlatformCtx, examples: string) =>
  `Use examples like ${examples} only as meaning references; render the actual visible words in ${copyLang(c)}, never in English unless the target language is English.`;

// 各平台一句话调性(英文,含该平台合规/克制基调),拼进英文合规硬规则。
const TONE = {
  amazon: "Style: restrained professional premium e-commerce, clean and uncluttered, absolutely no Taobao-style red/yellow promo.",
  ebay: "Style: trust-first inspection / product-archive look, rational and transparent, real-seller photo feel, no hype marketing. The goal is to let the buyer confirm exactly what they receive, not to over-persuade.",
  shopee: "Style: bright clean Southeast-Asia marketplace, mobile-friendly, mild promo allowed on non-cover images but the cover stays clean (never an over-loud Taobao poster); short English / local copy.",
  temu: "Style: clean white + big product + clear good-value 'affordable but reliable' feel (between Amazon restraint and a loud cheap poster, neither extreme), set quantity and size shown transparently; short marketplace copy, sizes in both cm and inch.",
  tiktokshop: "Style: clean shelf-compliant listing with TikTok content-commerce energy (light种草 feel), strong thumbnail impact, square composition, minimal text on the main image.",
  tiktok: "Style: native TikTok lifestyle / 种草 content look, real-life feel, clean and bright, very little text, scroll-stopping; white background optional (scene main allowed); short marketplace copy.",
  instagram: "Style: premium editorial lifestyle content (NOT a hard-sell ad), natural light, soft shadow, 2-4 unified colors, breathing space; product clearly identifiable but NOT filling the frame and NEVER an isolated white-background shot — it sits inside a real lifestyle scene; short bilingual hook copy allowed.",
} as const;

const PAL: Record<string, PlatformPalette> = {
  amazon:     { bg: "#f3f4f6", panel: "#ffffff", main: "#232f3e", accent: "#ff9900", ink: "#2a2e36", inkSoft: "#6b7280", line: "#e0e3e8" },
  ebay:       { bg: "#f3f5f8", panel: "#ffffff", main: "#2a3140", accent: "#3665f3", ink: "#2a2e36", inkSoft: "#6b7280", line: "#dfe4ea" },
  shopee:     { bg: "#fff5f1", panel: "#ffffff", main: "#ee4d2d", accent: "#f59e0b", ink: "#3a2a24", inkSoft: "#8a6f64", line: "#ffe0d4" },
  temu:       { bg: "#fff4ec", panel: "#ffffff", main: "#fb7701", accent: "#ff5000", ink: "#3a2a20", inkSoft: "#8a6f5e", line: "#ffe2cc" },
  tiktokshop: { bg: "#f4f4f6", panel: "#ffffff", main: "#161823", accent: "#fe2c55", ink: "#23252f", inkSoft: "#6b7280", line: "#e2e3e8" },
  tiktok:     { bg: "#f3f6f7", panel: "#ffffff", main: "#161823", accent: "#0fb9b1", ink: "#23252f", inkSoft: "#6b7280", line: "#dfe6e7" },
  instagram:  { bg: "#faf6f8", panel: "#ffffff", main: "#c13584", accent: "#f77737", ink: "#3a2e36", inkSoft: "#8a7a84", line: "#efe2ea" },
};

// 组合器:ANCHOR = grounding 前置(role[0]/module[0] 文生图);EDIT = 场景/标注前置 + 产品一致性尾随(图生图角色)。
const ANCHOR = (c: PlatformCtx, desc: string, plat: keyof typeof TONE) => `${groundIntl(c)} ${desc} ${hardRulesIntl(TONE[plat], copyLang(c))}`;
const EDIT = (c: PlatformCtx, desc: string, plat: keyof typeof TONE) => `${desc} ${keepIdentityIntl(c)} ${hardRulesIntl(TONE[plat], copyLang(c))}`;

// 货架平台共享英文文字模块(参数/FAQ/售后),仅配色不同。
const textModulesEN = (startIdx: number): PlatformDetailModule[] => [
  { index: startIdx, key: "specs", title: "Specifications", kind: "text", buildSvg: svgSpecsEN },
  { index: startIdx + 1, key: "faq", title: "FAQ", kind: "text", buildSvg: svgFaqEN },
  { index: startIdx + 2, key: "trust", title: "Why Buy From Us", kind: "text", buildSvg: svgTrustEN },
];

// ── Amazon(最克制 · A+ · 自家型号对比,绝不点竞品)─────────────────────────────────
const amazon: PlatformConfig = {
  id: "Amazon", aliases: ["Amazon", "amazon", "亚马逊", "AMZ", "amz"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: true, palette: PAL.amazon,
  mainRoles: [
    { index: 0, key: "white", title: "White Main", whiteBackground: true, buildPrompt: (c) => ANCHOR(c, "Amazon image #1, the strictest: the product ALONE, centered, on a 100% pure white background (RGB 255), filling ~85% of the frame, true materials, clean sharp edges, soft natural contact shadow. NO text, NO logo, NO border, NO color block, NO props, NO graphics.", "amazon") },
    { index: 1, key: "benefits", title: "Key Benefits", whiteBackground: false, buildPrompt: (c) => EDIT(c, `Build an Amazon key-benefits image: keep the product centered on a clean light-gray gradient background; ADD 3-4 thin clean callout lines pointing to real parts, each with a SHORT ${copyLang(c)} benefit label in small sans-serif (real benefits only).`, "amazon") },
    { index: 2, key: "lifestyle", title: "Lifestyle", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Generate a NEW Amazon lifestyle photo: place the product into a real, tasteful usage scene with natural light and shallow depth of field, product clearly dominant. Completely replace the white background with the real scene. No promo text.", "amazon") },
    { index: 3, key: "detail", title: "Detail Close-Up", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Macro close-up: zoom into the product's key material / texture / craftsmanship / structure on a clean light background, crisp, no text.", "amazon") },
    { index: 4, key: "size", title: "Size & Scale", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Amazon size & scale image: show the product's real dimensions / capacity with subtle dimension lines and a scale reference (hand / coin / common object) on a clean light background. Numbers only if real, else leave blank.", "amazon") },
  ],
  detailModules: [
    { index: 0, key: "hero", title: "Brand Hero", kind: "image", buildPrompt: (c) => ANCHOR(c, `Amazon A+ brand hero banner: a clean premium hero of the product in a tasteful branded setting, one short ${copyLang(c)} headline + subheadline, restrained.`, "amazon") },
    { index: 1, key: "problem", title: "Problem & Solution", kind: "image", buildPrompt: (c) => EDIT(c, `Amazon A+ problem→solution module: left a relatable everyday pain point, right the product solving it; restrained ${copyLang(c)} wording, no exaggeration.`, "amazon") },
    { index: 2, key: "benefits", title: "Key Benefits Grid", kind: "image", buildPrompt: (c) => EDIT(c, `Amazon A+ key-benefits grid: 3-4 benefit cards, each an icon + short ${copyLang(c)} label + one line; the core conversion module, clean and restrained.`, "amazon") },
    { index: 3, key: "lifestyle", title: "Lifestyle Use-Case", kind: "image", buildPrompt: (c) => EDIT(c, `Amazon A+ lifestyle use-case: the product in a real environment with natural light, short ${copyLang(c)} caption, product dominant.`, "amazon") },
    { index: 4, key: "detail", title: "Detail Close-Ups", kind: "image", buildPrompt: (c) => EDIT(c, "Amazon A+ detail close-ups: 2-3 macro shots of material / craftsmanship / structure on clean backgrounds.", "amazon") },
    { index: 5, key: "compare", title: "Compare Our Models", kind: "image", buildPrompt: (c) => EDIT(c, `Amazon A+ comparison: compare ONLY this brand's own model variants in a clean table-style layout; ${localizedExamples(c, "Model A / Model B / Model C")} NEVER reference or show competitor brands; factual, no exaggeration.`, "amazon") },
    ...textModulesEN(6),
  ],
};

// ── eBay(验货/确认导向 · 详情多文字 · 二手如实披露)─────────────────────────────────
const ebay: PlatformConfig = {
  id: "eBay", aliases: ["eBay", "ebay", "EBAY", "Ebay"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: true, palette: PAL.ebay,
  mainRoles: [
    { index: 0, key: "white", title: "White Search Main", whiteBackground: true, buildPrompt: (c) => ANCHOR(c, "eBay image #1, the search main: the full product centered on a white or light-gray background, filling 75-85%, completely shown, sharp edges, bright even light. NO text, NO watermark, NO border, NO promo label. Real-photo look.", "ebay") },
    { index: 1, key: "angle45", title: "45° Texture", whiteBackground: false, buildPrompt: (c) => EDIT(c, "eBay 45-degree texture shot: front and side of the product at 45° on a clean light background, natural shadow, showing material, thickness and finish. Real photo, no promo.", "ebay") },
    { index: 2, key: "structure", title: "Back / Side", whiteBackground: false, buildPrompt: (c) => EDIT(c, "eBay back / side / bottom structure shot: clearly show the product's structure, ports, labels, seams and hole positions, clean background, honest and real.", "ebay") },
    { index: 3, key: "detail", title: "Core Detail", whiteBackground: false, buildPrompt: (c) => EDIT(c, "eBay core detail close-up: sharp macro of material / ports / stitching / zipper / screen, true to life.", "ebay") },
    { index: 4, key: "size", title: "Size / Accessories", whiteBackground: false, buildPrompt: (c) => EDIT(c, "eBay size / accessories image: ruler or hand/object scale showing real dimensions, OR a flat-lay of exactly what's included. No invented accessories.", "ebay") },
    { index: 5, key: "condition", title: "Condition / Packaging", whiteBackground: false, buildPrompt: (c) => EDIT(c, "eBay condition / packaging image: for a NEW item show the packaging or a clean in-use scene; for a USED item honestly show real wear / scratches — never hide defects.", "ebay") },
  ],
  detailModules: [
    { index: 0, key: "hero", title: "Product Confirmation", kind: "image", buildPrompt: (c) => ANCHOR(c, "eBay detail first screen: a clear real-product confirmation shot, true color, archival / inspection feel, no marketing graphics.", "ebay") },
    { index: 1, key: "condition", title: "Real Product / Condition", kind: "image", buildPrompt: (c) => EDIT(c, "eBay real-product / condition photos: honestly show the actual item's structure, ports and any wear (for used items show flaws; do not hide or filter them). Real-seller-shot feel.", "ebay") },
    { index: 2, key: "itemdetails", title: "Item Details", kind: "text", buildSvg: svgSpecsEN },
    { index: 3, key: "condcompat", title: "Condition & Compatibility", kind: "text", buildSvg: svgFaqEN },
    { index: 4, key: "shipping", title: "Shipping & Returns", kind: "text", buildSvg: svgTrustEN },
  ],
};

// ── Shopee(东南亚 · 封面干净可轻促销 · 8 图说服链)──────────────────────────────────
const shopee: PlatformConfig = {
  id: "Shopee", aliases: ["Shopee", "shopee", "虾皮", "Shopee Mall"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: true, palette: PAL.shopee,
  mainRoles: [
    { index: 0, key: "white", title: "Clean Cover", whiteBackground: true, buildPrompt: (c) => ANCHOR(c, "Shopee image #1, the search cover: the full product on a white / light solid background, filling 60-75%, clean, not cropped. NO watermark, NO collage, NO border, NO promo text — the cover stays clean (never a loud Taobao poster).", "shopee") },
    { index: 1, key: "benefits", title: "Key Benefits", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Shopee key-benefits image: keep the product prominent, ADD up to 3 SHORT benefit labels (2-6 words), big and mobile-readable, mild bright promo allowed.", "shopee") },
    { index: 2, key: "scene", title: "Usage Scene", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Generate a NEW Shopee usage scene: place the product into a real Southeast-Asian everyday setting (desk / kitchen / bathroom / outdoor), a model's hand allowed. Completely replace the plain background with the real scene.", "shopee") },
    { index: 3, key: "detail", title: "Detail / Material", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Shopee detail / material close-up: macro of material / port / zipper / seam, true color, optional short label.", "shopee") },
    { index: 4, key: "spec", title: "Spec / Size", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Shopee spec / size image: show dimensions / capacity / weight / fit (important for cross-border SEA buyers), clean light layout, real numbers only.", "shopee") },
    { index: 5, key: "variant", title: "Variants / Trust", whiteBackground: false, buildPrompt: (c) => EDIT(c, `Shopee variants / packaging / trust image: show color variants or the package list with mild trust cues; ${localizedExamples(c, "in-stock / returns supported")} bright clean.`, "shopee") },
  ],
  detailModules: [
    { index: 0, key: "hero", title: "First-Screen Benefit", kind: "image", buildPrompt: (c) => ANCHOR(c, "Shopee detail first screen: a big clear product with one core benefit line, bright clean SEA style, mobile-first.", "shopee") },
    { index: 1, key: "benefits", title: "Key Benefits", kind: "image", buildPrompt: (c) => EDIT(c, "Shopee detail key-benefits: 3 benefit cards, each 2-6 words, big readable font, mild bright promo.", "shopee") },
    { index: 2, key: "scene", title: "Usage Scene", kind: "image", buildPrompt: (c) => EDIT(c, "Shopee detail usage scene: the product in a real SEA everyday-life setting; completely replace any plain background with the real scene.", "shopee") },
    { index: 3, key: "detail", title: "Detail Close-Up", kind: "image", buildPrompt: (c) => EDIT(c, "Shopee detail close-up: material / quality proof, true color, sharp.", "shopee") },
    { index: 4, key: "compare", title: "Pain / Comparison", kind: "image", buildPrompt: (c) => EDIT(c, "Shopee comparison: a generic ordinary product vs this product, honest, no false claims, bright clean.", "shopee") },
    { index: 5, key: "variant", title: "Variants / Package", kind: "image", buildPrompt: (c) => EDIT(c, "Shopee variants / package list: color/style variants and what's included, accurate to what ships.", "shopee") },
    ...textModulesEN(6),
  ],
};

// ── Temu(高性价比 · 尺寸提到第3 · 套装数量可见 · 痛点场景开场)──────────────────────
const temu: PlatformConfig = {
  id: "Temu", aliases: ["Temu", "temu", "拼多多海外", "拼多多跨境"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: true, palette: PAL.temu,
  mainRoles: [
    { index: 0, key: "white", title: "White Click Main", whiteBackground: true, buildPrompt: (c) => ANCHOR(c, "Temu image #1, the white click image: the product at ~80% on a white / light-gray clean background, 45° front, sharp, mild natural shadow (not cut-and-paste floating). For a multi-pack, the FULL set quantity must be visible. Clean, big, clear good-value feel.", "temu") },
    { index: 1, key: "benefits", title: "Key Benefits", whiteBackground: false, buildPrompt: (c) => EDIT(c, `Temu key-benefits image: 3-5 short icon benefits (≤4 words each); ${localizedExamples(c, "Waterproof / Foldable / Large Capacity")} value-for-money feel, no fake price.`, "temu") },
    { index: 2, key: "size", title: "Size / Spec", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Temu size / spec image (Temu puts this early — critical anti-return): show L×W×H, capacity, weight with a reference object and the set contents; sizes in both cm and inch, real numbers only.", "temu") },
    { index: 3, key: "material", title: "Material Detail", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Temu material-detail image: 2-3 magnified circles highlighting Thickened / Smooth Edge / Strong Buckle — proving 'cheap but not disposable junk'.", "temu") },
    { index: 4, key: "scene", title: "Real Scene", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Generate a NEW Temu real-life scene: place the product into a simple, life-like home setting (not luxury). Completely replace the plain background with the real scene.", "temu") },
    { index: 5, key: "set", title: "Set / Value", whiteBackground: false, buildPrompt: (c) => EDIT(c, `Temu set-list / value image: a package-included layout or generic-ordinary-vs-ours value framing or color variants; ${localizedExamples(c, "What You Get")} Quantities accurate.`, "temu") },
  ],
  detailModules: [
    { index: 0, key: "pain", title: "Pain-Point Scene", kind: "image", buildPrompt: (c) => ANCHOR(c, "Temu detail opener — a pain-point scene: a relatable messy / annoying everyday situation with a short pain title, and the product shown as the fix. Life-like, no exaggeration.", "temu") },
    { index: 1, key: "benefits", title: "Core Function", kind: "image", buildPrompt: (c) => EDIT(c, "Temu detail core-function: 3-5 benefits, ≤4 words each with icons, value feel.", "temu") },
    { index: 2, key: "size", title: "Size / Spec", kind: "image", buildPrompt: (c) => EDIT(c, "Temu detail size / spec: L×W×H / capacity / weight / fit with a reference object, cm + inch, real numbers only (critical anti-return).", "temu") },
    { index: 3, key: "material", title: "Material Detail", kind: "image", buildPrompt: (c) => EDIT(c, "Temu detail material: thickness / edge / buckle / zipper / anti-slip / waterproof macros, proving durability.", "temu") },
    { index: 4, key: "steps", title: "Usage Steps", kind: "image", buildPrompt: (c) => EDIT(c, `Temu detail usage steps: show three numbered steps; ${localizedExamples(c, "Step 1 / Step 2 / Step 3")} showing it's very simple, not troublesome.`, "temu") },
    { index: 5, key: "scene", title: "Usage Scenes", kind: "image", buildPrompt: (c) => EDIT(c, "Temu detail usage scenes: kitchen / bath / car / desk / dorm, life-like; replace the plain background with the real scene.", "temu") },
    { index: 6, key: "set", title: "Set / Value", kind: "image", buildPrompt: (c) => EDIT(c, `Temu detail set-list / value: package-included list or generic-ordinary-vs-ours table or multi-color; ${localizedExamples(c, "What You Get")} accurate quantities, clear good value.`, "temu") },
    ...textModulesEN(7),
  ],
};

// ── TikTok Shop(货架合规但有种草感 · US 须纯白 · 1:1 · 主图少字)──────────────────────
const tiktokshop: PlatformConfig = {
  id: "TikTok Shop", aliases: ["TikTok Shop", "Tiktok Shop", "tiktok shop", "TikTok商店", "TTS", "tts"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: true, palette: PAL.tiktokshop,
  mainRoles: [
    { index: 0, key: "white", title: "Compliant Main", whiteBackground: true, buildPrompt: (c) => ANCHOR(c, "TikTok Shop image #1, square 1:1, compliant click main: the product on a clean white / solid background (US market requires PURE white), filling 60-80%, front, natural shadow and real contact, soft highlight, sharp edges (NOT cut-and-paste floating). NO text, NO sticker, NO watermark, NO border, NO props.", "tiktokshop") },
    { index: 1, key: "angle", title: "45° / Side", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok Shop 45° / side image: confirm the real form, thickness and structure on a clean background.", "tiktokshop") },
    { index: 2, key: "scene", title: "Usage Scene", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Generate a NEW TikTok Shop usage scene with content-commerce immersion: the product in real-life use, short-video feel. Completely replace the plain background with the real scene.", "tiktokshop") },
    { index: 3, key: "benefits", title: "Key Selling Point", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok Shop key-selling-point image: ONE strongest reason, 1-3 short text tags max, clean and punchy, strong thumbnail impact.", "tiktokshop") },
    { index: 4, key: "detail", title: "Detail Close-Up", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok Shop detail close-up: material / craftsmanship macro, real not AI-looking.", "tiktokshop") },
    { index: 5, key: "size", title: "Size / Compare", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok Shop size / capacity image: hand / phone / model / cup-holder scale reference, explicit units, real numbers only.", "tiktokshop") },
  ],
  detailModules: [
    { index: 0, key: "pain", title: "Pain Scene", kind: "image", buildPrompt: (c) => ANCHOR(c, "TikTok Shop detail opener — a relatable pain scene (no scare / no exaggeration), product hinted as the fix, short-video种草 feel.", "tiktokshop") },
    { index: 1, key: "benefits", title: "Key Selling Point", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok Shop detail key point: ONE strongest point + 2-3 short tags, punchy, thumbnail impact.", "tiktokshop") },
    { index: 2, key: "scene", title: "Usage Scene", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok Shop detail usage scene: short-video种草 feel, product in a real environment; replace the plain background with the real scene.", "tiktokshop") },
    { index: 3, key: "proof", title: "Function Proof", kind: "image", buildPrompt: (c) => EDIT(c, `TikTok Shop detail function proof: make the benefit visible; ${localizedExamples(c, "leak-proof / before-after")} must be TRUE, no fake demo.`, "tiktokshop") },
    { index: 4, key: "detail", title: "Material Detail", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok Shop detail material: 2-3 real macro shots, true to life.", "tiktokshop") },
    { index: 5, key: "size", title: "Size / Spec", kind: "image", buildPrompt: (c) => EDIT(c, `TikTok Shop detail size / spec: explicit units with a model/object reference; ${localizedExamples(c, "40oz / 1.18L / Height 27cm")} real numbers only.`, "tiktokshop") },
    ...textModulesEN(6),
  ],
};

// ── TikTok(社交内容 · 白底可选 · 生活方式主图 · 1:1 · 种草框架)─────────────────────
const tiktok: PlatformConfig = {
  id: "TikTok", aliases: ["TikTok", "tiktok", "抖音国际版", "tik tok"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.tiktok,
  mainRoles: [
    { index: 0, key: "hero", title: "High-Click Main", whiteBackground: false, buildPrompt: (c) => ANCHOR(c, "TikTok high-click main image, square 1:1: the product front and clear at 60-75% on a clean bright background with a light lifestyle vibe (white optional, a light scene is fine), at most ONE short benefit phrase, scroll-stopping种草 feel.", "tiktok") },
    { index: 1, key: "scene", title: "Person / Lifestyle", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Generate a NEW TikTok person/hand/lifestyle scene: a real person or hand using the product in a natural daily moment; completely replace the background with the real scene, native social feel.", "tiktok") },
    { index: 2, key: "benefits", title: "Key Benefits", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok key-benefits image: ≤3 points with icons, no text pile-up, 1-second readable.", "tiktok") },
    { index: 3, key: "detail", title: "Detail Close-Up", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok detail close-up: material / structure / port / texture / craft, real.", "tiktok") },
    { index: 4, key: "size", title: "Size / Compare", whiteBackground: false, buildPrompt: (c) => EDIT(c, "TikTok size / capacity image: resolve size / capacity / fit doubts with a scale reference, real numbers only.", "tiktok") },
  ],
  detailModules: [
    { index: 0, key: "hero", title: "High-Click Main", kind: "image", buildPrompt: (c) => ANCHOR(c, "TikTok detail opener: a clean bright high-click image with a big clear product, light lifestyle vibe.", "tiktok") },
    { index: 1, key: "scene", title: "Real Usage Scene", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok detail real usage scene: who / where / how it feels, native种草 feel; replace the background with the real scene.", "tiktok") },
    { index: 2, key: "benefits", title: "Key Benefits", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok detail key benefits: ≤3 points + icon, 1-second readable.", "tiktok") },
    { index: 3, key: "detail", title: "Detail Close-Up", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok detail close-up: material / port / seal / seam macro, real.", "tiktok") },
    { index: 4, key: "steps", title: "Usage Steps", kind: "image", buildPrompt: (c) => EDIT(c, `TikTok detail usage steps: show three numbered steps like a short-video storyboard; ${localizedExamples(c, "Step 1 / Step 2 / Step 3")}`, "tiktok") },
    { index: 5, key: "audience", title: "Who It's For", kind: "image", buildPrompt: (c) => EDIT(c, "TikTok detail audience / scenarios: a 4-grid (Office / Gym / Travel / Outdoor...), relatable.", "tiktok") },
    { index: 6, key: "size", title: "Size / Spec", kind: "text", buildSvg: svgSpecsEN },
  ],
};

// ── Instagram(纯社交 · 禁白底 · 4:5竖版 · hero 合成 · 8图轮播 · 无密集文字模块)────────
const instagram: PlatformConfig = {
  id: "Instagram", aliases: ["Instagram", "instagram", "IG", "ig", "ins", "照片墙"], mainSize: "1024x1536", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.instagram,
  mainRoles: [
    { index: 0, key: "hero", title: "Lifestyle Hero", whiteBackground: false, buildPrompt: (c) => ANCHOR(c, `Instagram composed lifestyle HERO (4:5 vertical, NEVER an isolated white-background shot): the product at 35-60% inside a real premium lifestyle scene with natural light and soft shadow; a one-line ${copyLang(c)} hook (result + feeling) near the top, 2-3 light benefit tags, a small brand logo in a corner, and a soft CTA at the bottom. Editorial, breathing space.`, "instagram") },
    { index: 1, key: "ugc", title: "UGC Variant", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Instagram UGC-style variant: the product held / used by a real person, candid native-feed look, minimal text. Keep it a lifestyle scene, never white-bg.", "instagram") },
    { index: 2, key: "minimal", title: "Premium Minimal", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Instagram premium-minimal variant: the product on a tasteful styled surface with props and soft natural light, editorial product photography, 2-4 unified colors. Lifestyle, never sterile white-bg.", "instagram") },
    { index: 3, key: "detail", title: "Detail / Texture", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Instagram detail / texture close-up: macro of material / craft conveying premium quality, soft natural light.", "instagram") },
    { index: 4, key: "scenefn", title: "Scene + Function", whiteBackground: false, buildPrompt: (c) => EDIT(c, "Instagram scene-function variant: the product clearly doing its job in a real moment, light benefit caption, aspirational but believable.", "instagram") },
  ],
  detailModules: [
    { index: 0, key: "cover", title: "Cover Hero", kind: "image", buildPrompt: (c) => ANCHOR(c, "Instagram carousel cover hero (4:5): product + lifestyle scene + one-line hook + small logo + light CTA, scroll-stopping editorial. Never white-bg.", "instagram") },
    { index: 1, key: "scene", title: "Scene Immersion", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel scene immersion: the product in real use with hands / people / action, minimal text; replace any plain background with a real lifestyle scene.", "instagram") },
    { index: 2, key: "benefits", title: "Key Benefits", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel benefits: one result-title + 3 short benefits, kept light and airy.", "instagram") },
    { index: 3, key: "detail", title: "Detail Close-Up", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel detail close-up: material / texture / craft, premium-vs-cheap perception, soft light.", "instagram") },
    { index: 4, key: "pain", title: "Pain / Solution", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel pain→solution: a tasteful Before/After or Problem/Solution, still editorial not a hard ad.", "instagram") },
    { index: 5, key: "multiscene", title: "Multi-Scene", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel multi-scene: a 3-4 scene grid (Home / Work / On-the-go / Outdoor), unified premium tone.", "instagram") },
    { index: 6, key: "trust", title: "Social Proof", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel social proof: UGC / creator-style shots conveying 'loved by our customers' (no fabricated ratings or review counts).", "instagram") },
    { index: 7, key: "cta", title: "Closing CTA", kind: "image", buildPrompt: (c) => EDIT(c, "Instagram carousel closing CTA: the product reappears with a short value summary and a soft CTA, editorial.", "instagram") },
  ],
};

export const INTERNATIONAL_PLATFORMS: PlatformConfig[] = [amazon, ebay, shopee, temu, tiktokshop, tiktok, instagram];
