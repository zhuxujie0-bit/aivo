// ── DetailPageBlueprint: category-aware section planning ───────────────────────
//
// THE PROBLEM this solves (owner insight, 2026-06-23, Phase-1 piece "D")
// The detail-page planner used to force the SINGLE fixed structure
// (DETAIL_PAGE_FORMAT_CHINESE = 8 sections / DETAIL_PAGE_FORMAT_WESTERN = 6) on
// EVERY product. That made a 海参 (dried seafood) get a 小面包 (snack) structure
// and a 精华液 (serum) get a food structure — sections that make no sense for the
// product. The 乳酸菌小面包 result was good *because* the fixed structure happened
// to fit a snack; it does NOT fit other categories.
//
// THE FIX
// A lightweight blueprint layer: a per-category ORDERED list of SectionSpec
// (sectionType + role + guidance). A keyword classifier picks the category from the
// product description (+ optional category/subcategory request inputs). The planner
// then uses the chosen blueprint's section list as the SECTION PLAN instead of
// always forcing DETAIL_PAGE_FORMAT_*. The de-fabricated CHINESE/WESTERN templates
// become per-category GUIDANCE, not a universal mandate.
//
// ★ NO REGRESSION GUARANTEE
// `food_snack` and the `general` fallback intentionally resolve to the EXISTING
// DETAIL_PAGE_FORMAT_CHINESE/WESTERN structure verbatim, so the current good
// 乳酸菌 output (copy-rich, product-consistent) is reproduced unchanged. Only the
// NEW categories (seafood_dry_goods, beauty_serum, drinkware, accessories_watch)
// introduce distinct structures.
//
// SEPARATION OF CONCERNS / REUSE, DON'T DUPLICATE
// This module owns ONLY the section-plan shape + classifier. The copy/compliance
// rules stay in copy-policy.ts + compliance-guard.ts (still injected alongside the
// blueprint block by the route). The food keyword set is the SAME spirit as
// compliance-guard's detectFood, but this returns a FINER category (seafood vs
// snack vs serum), so it keeps its own tuned keyword lists — the food-efficacy ban
// itself still flows through resolveIsFood in the route, unchanged.

import { DETAIL_PAGE_FORMAT_CHINESE, DETAIL_PAGE_FORMAT_WESTERN } from "@/lib/knowledge-base";

// ── Types ───────────────────────────────────────────────────────────────────────

/** The product categories that have a dedicated section plan. `general` is the
 *  fallback whose blueprint == the existing fixed CHINESE/WESTERN format. */
export type DetailCategory =
  | "food_snack"
  | "seafood_dry_goods"
  | "beauty_serum"
  | "drinkware"
  | "accessories_watch"
  | "general";

/** One planned section in a blueprint. `guidance` is the per-section instruction the
 *  planner renders into the layout prompt — it describes WHAT this panel should show
 *  for THIS category, not the universal template. */
export interface SectionSpec {
  /** Stable machine id for the section, e.g. "hero", "rehydration_compare". */
  sectionType: string;
  /** One-phrase human role label (bilingual hint), e.g. "主图 Hero". */
  role: string;
  /** Layout/content guidance for the planner (composition only, compliance-safe). */
  guidance: string;
}

/** An ordered, category-specific section plan. */
export interface DetailPageBlueprint {
  category: DetailCategory;
  /** Ordered section specs; planner emits one image per spec (capped by billing). */
  sections: SectionSpec[];
  /** Whether this blueprint delegates wholesale to the legacy fixed format string
   *  (true for food_snack/general). When true the route injects the legacy format
   *  text verbatim so the proven snack/general output never regresses. */
  usesLegacyFormat: boolean;
}

// ── Classifier ──────────────────────────────────────────────────────────────────
//
// Keyword → category. ORDER MATTERS: the most specific categories are tested first
// (seafood and serum are themselves "food/beauty"-adjacent, so they must win before
// the broad food_snack net). An explicit request `category`/`subcategory` short-
// circuits the text scan when it maps cleanly. Anything unmatched → general (which
// reproduces the current behavior, so unknown products are never made worse).

// Explicit category strings the frontend MIGHT send (future-proofing; never required).
const EXPLICIT_CATEGORY_MAP: Record<string, DetailCategory> = {
  seafood: "seafood_dry_goods",
  seafood_dry_goods: "seafood_dry_goods",
  dried_seafood: "seafood_dry_goods",
  海参: "seafood_dry_goods",
  干货: "seafood_dry_goods",
  serum: "beauty_serum",
  beauty: "beauty_serum",
  beauty_serum: "beauty_serum",
  skincare: "beauty_serum",
  护肤: "beauty_serum",
  精华: "beauty_serum",
  drinkware: "drinkware",
  杯子: "drinkware",
  watch: "accessories_watch",
  accessories_watch: "accessories_watch",
  手表: "accessories_watch",
  food: "food_snack",
  snack: "food_snack",
  food_snack: "food_snack",
  零食: "food_snack",
  食品: "food_snack",
};

// Per-category keyword nets, tested in this priority order. Substring match against
// the lowercased product text. Tight lists to keep false-positives low.
const CATEGORY_KEYWORDS: Array<{ category: DetailCategory; keywords: string[] }> = [
  // Dried seafood / 干货 — must beat the generic food net (海参 is also "食品").
  {
    category: "seafood_dry_goods",
    keywords: [
      "海参", "干海参", "淡干海参", "鲍鱼", "干鲍", "花胶", "鱼胶", "鱼翅", "瑶柱",
      "干贝", "海米", "虾干", "鱼干", "鱿鱼干", "海产干货", "干货", "燕窝", "海味",
      "sea cucumber", "abalone", "fish maw", "dried seafood", "scallop", "dried scallop",
    ],
  },
  // Beauty serum / skincare — must beat any generic net.
  {
    category: "beauty_serum",
    keywords: [
      "精华液", "精华", "护肤", "面霜", "乳液", "爽肤水", "化妆水", "原液", "安瓶",
      "玻尿酸", "烟酰胺", "视黄醇", "面膜", "眼霜", "肌底液", "美容液", "护理油",
      "serum", "essence", "skincare", "skin care", "moisturizer", "moisturiser",
      "ampoule", "hyaluronic", "niacinamide", "retinol", "toner", "facial",
    ],
  },
  // Drinkware — cups/bottles/mugs (the vessel, not the drink).
  {
    category: "drinkware",
    keywords: [
      "保温杯", "水杯", "马克杯", "玻璃杯", "随行杯", "焖烧杯", "吸管杯", "运动水壶",
      "水壶", "茶杯", "咖啡杯", "杯子",
      "tumbler", "mug", "water bottle", "drinkware", "thermos", "flask", "cup",
    ],
  },
  // Watches / wrist accessories.
  {
    category: "accessories_watch",
    keywords: [
      "手表", "腕表", "机械表", "石英表", "智能手表", "电子表", "表盘", "表带",
      "watch", "wristwatch", "timepiece", "smartwatch", "watchband", "watch strap",
    ],
  },
  // Generic food / snack — the BROAD net; mirrors compliance-guard's food keywords
  // (minus the seafood ones, which are claimed above). food_snack uses the legacy
  // format so this preserves the current 乳酸菌 behavior.
  {
    category: "food_snack",
    keywords: [
      "面包", "零食", "饼干", "糕点", "蛋糕", "巧克力", "糖果", "坚果", "干果",
      "果脯", "蜜饯", "枫糖浆", "糖浆", "蜂蜜", "果汁", "饮料", "饮品", "茶叶", "茶",
      "咖啡", "牛奶", "酸奶", "奶粉", "麦片", "燕麦", "米", "面粉", "调味", "酱",
      "食品", "速食", "罐头", "snack", "bread", "cookie", "biscuit", "chocolate",
      "candy", "cereal", "oat", "honey", "syrup", "juice", "coffee", "tea", "food",
    ],
  },
];

/**
 * Classify a product into a DetailCategory from its description, with optional
 * explicit category/subcategory hints. Deterministic + pure.
 *
 * Priority:
 *   1. explicit `category`/`subcategory` that maps cleanly (exact-token or contains),
 *   2. keyword nets in CATEGORY_KEYWORDS order (specific → broad),
 *   3. fallback `general` (== current fixed-format behavior; never makes things worse).
 */
export function classifyCategory(
  productDesc?: string | null,
  category?: string | null,
  subcategory?: string | null,
): DetailCategory {
  // 1. explicit hint — exact key, else substring of a known key/value
  for (const hint of [category, subcategory]) {
    const h = (hint ?? "").trim().toLowerCase();
    if (!h) continue;
    if (EXPLICIT_CATEGORY_MAP[h]) return EXPLICIT_CATEGORY_MAP[h];
    for (const key of Object.keys(EXPLICIT_CATEGORY_MAP)) {
      if (h.includes(key)) return EXPLICIT_CATEGORY_MAP[key];
    }
  }

  // 2. keyword scan of the description (lowercased; CJK is unaffected by lowering)
  const t = (productDesc ?? "").toLowerCase();
  if (t.trim()) {
    for (const { category: cat, keywords } of CATEGORY_KEYWORDS) {
      if (keywords.some((k) => t.includes(k))) return cat;
    }
  }

  // 3. fallback
  return "general";
}

// ── Per-category section plans ────────────────────────────────────────────────────
//
// Each NEW category lists distinct, category-true sections. The guidance is
// composition/marketing-layout only (compliance-safe): it never instructs the model
// to fabricate certs/stats — the copy-policy block (injected alongside by the route)
// still governs what TEXT may render, and the runtime guard still strips/blocks.
//
// food_snack + general delegate to the legacy fixed format (usesLegacyFormat), so the
// route injects DETAIL_PAGE_FORMAT_* verbatim → the current good 乳酸菌 output holds.

const SEAFOOD_SECTIONS: SectionSpec[] = [
  { sectionType: "hero", role: "主图 Hero",
    guidance: "全幅产品主图：干海参实物为绝对主体，深色高级感背景，品牌名与一句产品真实卖点（取自 APPROVED COPY）。文字最少化。" },
  { sectionType: "rehydration_compare", role: "泡发前后对比 Rehydration Before/After",
    guidance: "左右对比版式：左为干参原状、右为泡发后饱满状态，箭头或分隔线连接；强调体积/形态变化的真实呈现（不写虚假倍数，除非用户提供真实泡发率）。" },
  { sectionType: "spec_table", role: "规格 (干重·泡发率) Spec",
    guidance: "规格信息板：干重、头数/规格、泡发率等真实参数表格化呈现；仅在用户提供真实数值时标注数字，否则示意结构。深色背景配品牌色。" },
  { sectionType: "origin_trace", role: "产地溯源 Origin",
    guidance: "产地溯源版面：海域/产区意象背景，产品居于画面一侧，配真实产地说明文案（取自 APPROVED COPY）；不编造认证徽章。" },
  { sectionType: "texture_detail", role: "品质细节 Quality Detail",
    guidance: "微距细节图：参刺、肉质、纹理特写，体现干燥度与品质；旁注真实品质卖点文案。" },
  { sectionType: "cooking_scene", role: "食用场景 Serving Scene",
    guidance: "食用/烹饪生活场景：泡发后的海参入菜或盛盘的真实生活化画面，温暖自然光；产品清晰可见。不得出现任何食品功效/养生宣称。" },
  { sectionType: "quality_assurance", role: "品质保障 Quality Assurance",
    guidance: "品质保障收尾：产品醒目呈现，配品质/工艺/储存说明的真实文案与简洁规格表；无凭证不出现认证徽章、销量或退款承诺。" },
];

const SERUM_SECTIONS: SectionSpec[] = [
  { sectionType: "hero", role: "主图 Hero",
    guidance: "全幅产品主图：精华液瓶身为主体，干净高级背景（柔光/渐变/质感台面皆可），品牌名与一句真实核心卖点。文字最少化。" },
  { sectionType: "texture_application", role: "质地·上脸 Texture & Application",
    guidance: "质地与上脸演示：滴管滴落/手背涂抹的精华质地特写（水润/丝滑等真实质感描述），柔焦背景；旁注质地相关 APPROVED COPY。" },
  { sectionType: "ingredients", role: "核心成分 Key Ingredients",
    guidance: "核心成分版面：只列出用户提供的真实成分名称（如玻尿酸/烟酰胺等成分词本身可列），以成分卡/图标排布；★ 功效宣称走硬禁止——不得出现美白/抗皱/淡纹/抗氧化等功效词，只呈现成分名与中性描述。" },
  { sectionType: "skin_types", role: "适用肤质 Suitable Skin Types",
    guidance: "适用肤质版面：以图标+短标签列出适用肤质（干性/油性/混合/敏感等，取自 APPROVED COPY 或中性描述），干净版式；不作疗效承诺。" },
  { sectionType: "usage_ritual", role: "使用方式 Usage",
    guidance: "使用步骤/场景：早晚护肤流程或上脸使用的生活化画面，柔和光线，产品清晰；步骤文字简洁，不含功效断言。" },
  { sectionType: "spec", role: "规格 Spec",
    guidance: "规格信息板：净含量、瓶型、质地类型等真实参数表格化；仅在用户提供真实数值时标注容量数字。深色或品牌色背景。" },
  { sectionType: "quality_assurance", role: "品质保障 Quality Assurance",
    guidance: "品质保障收尾：产品醒目呈现，配品质/正品/包装说明的真实文案与简洁规格表；无凭证不出现认证徽章、评分或退款承诺。" },
];

const DRINKWARE_SECTIONS: SectionSpec[] = [
  { sectionType: "hero", role: "主图 Hero",
    guidance: "全幅产品主图：杯体为主体，干净或场景化背景，品牌名与一句真实卖点（如材质/容量，仅在已知时）。文字最少化。" },
  { sectionType: "insulation_or_feature", role: "核心功能 Core Feature",
    guidance: "核心功能演示：保温/密封/防漏等真实功能的可视化（如热饮冒气、倒置不漏的示意），配功能卖点文案；不夸大时长数字，除非用户提供。" },
  { sectionType: "material_detail", role: "材质细节 Material Detail",
    guidance: "材质与工艺细节特写：杯口、内胆、杯盖结构微距，体现真实材质（如不锈钢/玻璃，仅在已知时标注）；旁注真实材质卖点。" },
  { sectionType: "capacity_scene", role: "容量·场景 Capacity & Scene",
    guidance: "容量与使用场景：办公室/通勤/运动/居家等真实生活场景中手持或使用，自然光；产品清晰，容量仅在用户提供真实数值时标注。" },
  { sectionType: "spec_table", role: "规格 Spec",
    guidance: "规格信息板：容量、尺寸、重量、材质等真实参数表格化；尺寸/容量数字仅在用户提供时标注，否则示意结构。" },
  { sectionType: "quality_assurance", role: "品质保障 Quality Assurance",
    guidance: "品质保障收尾：产品醒目呈现，配品质/工艺/清洁说明的真实文案与简洁规格表；无凭证不出现认证徽章、销量或退款承诺。" },
];

const WATCH_SECTIONS: SectionSpec[] = [
  { sectionType: "hero", role: "主图 Hero",
    guidance: "全幅产品主图：腕表为主体，高级深色或质感背景，品牌名与一句真实卖点。文字最少化。" },
  { sectionType: "dial_detail", role: "表盘细节 Dial Detail",
    guidance: "表盘微距特写：指针、刻度、表盘纹理、镜面的真实细节呈现，光影考究；旁注真实工艺/设计卖点文案。" },
  { sectionType: "movement_or_function", role: "机芯/功能 Movement / Function",
    guidance: "机芯或功能版面：机械机芯/石英/智能功能的真实呈现（如背透机芯、功能图标）；只描述真实功能，不作虚假精度宣称。" },
  { sectionType: "wrist_scene", role: "佩戴场景 On-Wrist Scene",
    guidance: "佩戴生活场景：商务/休闲/运动等真实场景中的腕上效果，自然光，产品清晰可见。" },
  { sectionType: "strap_material", role: "表带·材质 Strap & Material",
    guidance: "表带与材质细节：表带材质、扣具、表壳工艺特写，体现真实材质（仅在已知时标注）；旁注真实材质卖点。" },
  { sectionType: "spec_table", role: "规格 Spec",
    guidance: "规格信息板：表径、厚度、防水等级、机芯类型等真实参数表格化；数字仅在用户提供真实数值时标注。" },
  { sectionType: "quality_assurance", role: "品质保障 Quality Assurance",
    guidance: "品质保障收尾：产品醒目呈现，配品质/工艺/保修说明的真实文案与简洁规格表；无凭证不出现认证徽章、销量或退款承诺。" },
];

// Registry of the NEW (non-legacy) category section plans.
const BLUEPRINT_SECTIONS: Partial<Record<DetailCategory, SectionSpec[]>> = {
  seafood_dry_goods: SEAFOOD_SECTIONS,
  beauty_serum: SERUM_SECTIONS,
  drinkware: DRINKWARE_SECTIONS,
  accessories_watch: WATCH_SECTIONS,
};

/**
 * Resolve the blueprint for a category. `food_snack` and `general` delegate to the
 * legacy fixed format (usesLegacyFormat=true) so the route injects
 * DETAIL_PAGE_FORMAT_* verbatim and the proven snack/general output is unchanged.
 *
 * `isChinese` selects the section COUNT for the legacy path (8 vs 6) — the new
 * categories define their own ordered list regardless of market (the route still
 * caps the rendered count by the billing cap).
 */
export function getBlueprint(category: DetailCategory, isChinese: boolean): DetailPageBlueprint {
  const custom = BLUEPRINT_SECTIONS[category];
  if (custom) {
    return { category, sections: custom, usesLegacyFormat: false };
  }
  // Legacy path: synthesize a thin SectionSpec list ONLY for bookkeeping/length;
  // the route injects the real format string (DETAIL_PAGE_FORMAT_*) for guidance.
  const legacyCount = isChinese ? 8 : 6;
  const sections: SectionSpec[] = Array.from({ length: legacyCount }, (_, i) => ({
    sectionType: `legacy_${i + 1}`,
    role: `Section ${i + 1}`,
    guidance: "", // guidance lives in the legacy format string, not here
  }));
  return { category, sections, usesLegacyFormat: true };
}

// ── Blueprint → planner block ─────────────────────────────────────────────────────

/**
 * Render the chosen blueprint into the injectable "SECTION PLAN" text that REPLACES
 * the old hard-coded DETAIL_PAGE_FORMAT_* in the planner prompts.
 *
 *  · Legacy blueprint (food_snack/general) → returns the legacy format string
 *    verbatim (CHINESE when isChinese, else WESTERN) so the proven structure holds.
 *  · New blueprint → an ordered, numbered list of the category's SectionSpecs with
 *    their role + guidance, plus the same compliance-safe framing line.
 */
export function buildBlueprintBlock(blueprint: DetailPageBlueprint, isChinese: boolean): string {
  if (blueprint.usesLegacyFormat) {
    return isChinese ? DETAIL_PAGE_FORMAT_CHINESE : DETAIL_PAGE_FORMAT_WESTERN;
  }

  const header =
    `Category-aware detail-page plan for a ${blueprint.category.replace(/_/g, " ")} product — ` +
    `${blueprint.sections.length} sections in this exact order. Describe LAYOUT/COMPOSITION only, ` +
    `using ONLY product-true facts and information the user actually provided. NEVER invent sales ` +
    `numbers, ratings, review counts, certifications, badges, or refund promises. This is a ` +
    `${blueprint.category.replace(/_/g, " ")} product — do NOT use a structure meant for a ` +
    `different category (e.g. no snack/food sections for non-food products):`;

  const lines = blueprint.sections
    .map((s, i) => `${i + 1}. ${s.role} — ${s.guidance}`)
    .join("\n");

  return `${header}\n${lines}`;
}

/** The billing/section cap by market (kept identical to the route's historical
 *  `isChinese ? 8 : 6`). Exported so the route caps the rendered plan AND charges
 *  consistently. New blueprints with ≤cap sections render in full; anything longer
 *  is truncated to the cap (never increases the charge). */
export function sectionCapFor(isChinese: boolean): number {
  return isChinese ? 8 : 6;
}
