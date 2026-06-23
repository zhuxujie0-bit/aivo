// ── Copy Policy: the prompt-side rule-layering compiler ─────────────────────────
//
// WHY THIS EXISTS (owner insight, 2026-06-23)
// We OVER-CORRECTED. To stop the model fabricating fake certs/stats, the
// de-fabricated detail-page templates + the compliance guard made our images
// text-light and bland. A competitor's set for the SAME product is far more usable
// because its restrictions are LAYERED, not all hard-prohibitions:
//   · the product anchor is held,
//   · a full e-commerce template is used,
//   · COPY COMES FROM THE USER'S SELLING POINTS and IS rendered into the images,
//   · the model is FREE on scene / composition / layout,
//   · "no text / no label" is NOT enforced to death.
// The image model CAN render decent Chinese e-commerce copy — so the fix is to
// ALLOW a whitelisted set of copy, not suppress all text.
//
// WHAT THIS IS
// A small COMPILER that turns the user's product input into a five-tier policy:
//   · hard_rules        — never-negotiable: product consistency (Product Anchor) +
//                         the BLOCK categories (fake-cert-as-illegal / fake
//                         ratings·sales / FOOD-EFFICACY / medical / illegal
//                         exaggeration).
//   · soft_rules        — background / composition / style / scene: the model is FREE.
//   · requires_evidence — 100% / 无添加 / 认证 / 评分 / 销量 / 退款 / 原产地: render
//                         ONLY if matching `evidence` is present (else stripped by the
//                         existing evidence-gated guard).
//   · approved_copy     — the text the model IS ALLOWED to render in the image,
//                         DERIVED from the user's selling points (商品名称 / 核心卖点 /
//                         适用人群 / 使用场景 / 规格). The model must NOT invent copy
//                         outside this list.
//   · forbidden_copy    — text that must NEVER render: the food-efficacy / medical
//                         list + the unverified evidence-gated terms.
//
// SEPARATION OF CONCERNS / REUSE, DON'T DUPLICATE
// This compiler shapes the PROMPT (what we tell the planner + image model). The
// RUNTIME backstop stays in src/lib/compliance-guard.ts (`applyCompliance` still
// strips/blocks the generated prompt before the fal call). The forbidden vocab is
// imported FROM compliance-guard (MEDICAL_FORBIDDEN_TERMS / FOOD_EFFICACY_FORBIDDEN_TERMS
// / EVIDENCE_GATED_TERMS) so there is ONE source of the words — no drift between the
// prompt we build and the guard that polices it.
//
// Product Anchor is referenced, NEVER weakened — product consistency is a hard rule.

import {
  MEDICAL_FORBIDDEN_TERMS,
  FOOD_EFFICACY_FORBIDDEN_TERMS,
  EVIDENCE_GATED_TERMS,
  type Evidence,
} from "@/lib/compliance-guard";

export interface CopyPolicy {
  /** Never-negotiable rules (product consistency + the BLOCK categories). */
  hard_rules: string[];
  /** Areas where the model is FREE (background / composition / style / scene). */
  soft_rules: string[];
  /** Terms renderable ONLY when matching `evidence` is supplied (else stripped). */
  requires_evidence: string[];
  /** In-image copy the model IS allowed to render — derived from user input. */
  approved_copy: string[];
  /** In-image copy that must NEVER render (efficacy/medical + unverified gated). */
  forbidden_copy: string[];
}

export interface CopyPolicyInput {
  /** The product description / selling-points text the user supplied. */
  productDesc?: string | null;
  /** Whether the product is food/beverage (enables the food-efficacy hard block). */
  isFood?: boolean;
  /** Seller proof that unlocks evidence-gated terms (kept out of forbidden_copy). */
  evidence?: Evidence;
}

// ── approved_copy derivation ────────────────────────────────────────────────────
//
// The user's input may be STRUCTURED (mirroring the competitor's optimized input):
//   商品名称=…; 核心卖点=… / … / …; 适用人群=…; 使用场景=…; 规格=…
// …or free-text. We pull short, render-ready Chinese phrases from BOTH shapes:
//   1. split on the field labels (商品名称 / 核心卖点 / 适用人群 / 使用场景 / 规格 /
//      产品名称 / 卖点 / 特点 / 适用 / 场景 / 用途) when present,
//   2. split every field's value on copy separators ( / 、 ， , ; ； 。 \n | 和 ),
//   3. keep phrases that read like a marketing callout (2–14 CJK chars, not a full
//      sentence), dropping pure connectives and overlong clauses.
// The result is a deduped whitelist the model may render verbatim as headlines /
// callouts. forbidden terms are removed defensively at the end.

const FIELD_LABELS = [
  "商品名称", "产品名称", "品名",
  "核心卖点", "卖点", "主要卖点", "特点", "亮点", "特性",
  "适用人群", "适用", "适合人群", "目标人群",
  "使用场景", "场景", "适用场景", "用途",
  "规格", "包装", "净含量",
];

// Strip the leading "标签=" / "标签：" / "标签:" so the value is what we keep.
const LABEL_PREFIX_RE = new RegExp(`^\\s*(?:${FIELD_LABELS.join("|")})\\s*[=:：]?\\s*`);

// Separators inside a field value that delimit individual callouts.
const PHRASE_SPLIT_RE = /[\/、，,;；。|｜]+|\s—\s|\s-\s/;

// A phrase qualifies as approved in-image copy when it's a short, render-ready
// fragment: contains CJK, 2–16 visible chars after trimming, and is not a long
// run-on sentence (>16 chars often reads as prose the model would mangle as text).
const MIN_LEN = 2;
const MAX_LEN = 16;

// Pure connectives / filler that should never become a standalone callout.
const FILLER = new Set(["和", "与", "及", "或", "的", "等", "即享", "即可", "可", "让", "更"]);

function cleanPhrase(s: string): string {
  return s
    .replace(LABEL_PREFIX_RE, "")
    .replace(/[（(][^）)]*[）)]/g, (m) => m) // keep parenthetical specs as-is
    .replace(/^[\s、，,。;；:：=]+|[\s、，,。;；:：=]+$/g, "")
    .trim();
}

/**
 * Derive the approved in-image copy whitelist from the user's product description /
 * selling points. Returns a deduped list of short Chinese callout phrases the image
 * model is allowed to render. Empty input → empty list (then the planner falls back
 * to product-fidelity-only, never inventing copy).
 */
export function deriveApprovedCopy(productDesc?: string | null): string[] {
  const raw = (productDesc ?? "").trim();
  if (!raw) return [];

  // Break into field-value chunks: split on each label so "核心卖点=A / B" and the
  // following "适用人群=…" don't bleed together. We split on the labels but keep the
  // label-stripped value of each chunk.
  const labelSplitter = new RegExp(`(?=(?:${FIELD_LABELS.join("|")})\\s*[=:：])`, "g");
  const chunks = raw.split(labelSplitter).flatMap((c) => c.split(/[\n;；]+/));

  const out: string[] = [];
  const seen = new Set<string>();
  for (const chunk of chunks) {
    const value = cleanPhrase(chunk);
    if (!value) continue;
    for (const partRaw of value.split(PHRASE_SPLIT_RE)) {
      const p = cleanPhrase(partRaw);
      if (!p) continue;
      // length gate (count CJK + latin loosely by code units; fine for Chinese)
      const len = [...p].length;
      if (len < MIN_LEN || len > MAX_LEN) continue;
      if (FILLER.has(p)) continue;
      // must contain at least one CJK char or be a spec like "150g"
      if (!/[一-鿿]/.test(p) && !/\d/.test(p)) continue;
      if (seen.has(p)) continue;
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

// ── Static rule layers ──────────────────────────────────────────────────────────
// hard / soft / requires_evidence are mostly product-agnostic; only the food-efficacy
// hard rule toggles on `isFood`. requires_evidence drops a term once its evidence is
// supplied (so a proven "认证" is no longer flagged as gated). forbidden_copy is the
// projection of the BLOCK vocab (+ unverified gated terms).

const HARD_RULES_BASE = [
  "产品一致性（Product Anchor）：产品的造型、比例、包装结构、主色、材质、标签位置必须与参考保持一致，不得编造新品牌/容量/认证标识/包装结构。",
  "禁止把虚假认证当作合法资质渲染（无真实凭证时不得出现“认证/权威认证/官方认证”等字样或徽章）。",
  "禁止虚假评分/销量（如 4.9星、1000+评价、销量第一、好评率）。",
  "禁止医疗/疗效宣称（治疗、治愈、根治、消炎、临床、无副作用等）。",
  "禁止违法夸大（100%有效、永久、根治、无副作用、极限词等）。",
];
const HARD_RULE_FOOD =
  "食品类功效词硬禁止（抗氧化、提高免疫力、促进消化、改善疲劳、减肥、排毒、养生等一律不得出现）。";

const SOFT_RULES = [
  "背景：自由设计——纯色/渐变/场景/材质背景皆可。",
  "构图与版式：自由——主体位置、分栏、留白、图标、标题排版、色块由模型自由发挥。",
  "风格与氛围：自由——光线、质感、色调、情绪贴合品类与平台。",
  "使用场景：自由设计真实生活化场景（办公室/通勤/居家/户外等）。",
];

/**
 * Compile the layered copy policy for a product. Pure + deterministic.
 */
export function compileCopyPolicy(input: CopyPolicyInput): CopyPolicy {
  const { productDesc, isFood, evidence } = input;
  const ev = evidence ?? {};

  const approved_copy = deriveApprovedCopy(productDesc);

  // requires_evidence: list the gated terms whose evidence is NOT supplied. (When the
  // seller proves a term, it leaves this list — the guard will then ALLOW it.)
  const hasCert =
    truthy(ev.verified_certifications) || truthy(ev.uploaded_certification_files);
  const hasRating = truthy(ev.verified_rating);
  const hasSales = truthy(ev.verified_sales);
  const hasRefund = truthy(ev.verified_refund_policy);
  const hasClaims = (ev.verified_claims?.length ?? 0) + (ev.verified_specs?.length ?? 0) > 0;
  const requires_evidence = EVIDENCE_GATED_TERMS.filter((t) => {
    if (/认证/.test(t)) return !hasCert;
    if (/评分|好评|星/.test(t)) return !hasRating;
    if (/销量|热销|月销/.test(t)) return !hasSales;
    if (/退款|退货|赔/.test(t)) return !hasRefund;
    // 100% / 无添加 / 原产地 / 纯天然 — backed by a verified claim/spec
    return !hasClaims;
  });

  // forbidden_copy: medical + (food-efficacy when food) + the still-gated terms.
  const forbidden_copy = dedupe([
    ...MEDICAL_FORBIDDEN_TERMS,
    ...(isFood ? FOOD_EFFICACY_FORBIDDEN_TERMS : []),
    ...requires_evidence,
  ]);

  const hard_rules = [...HARD_RULES_BASE, ...(isFood ? [HARD_RULE_FOOD] : [])];

  return {
    hard_rules,
    soft_rules: SOFT_RULES,
    requires_evidence,
    approved_copy: approved_copy.filter((c) => !forbidden_copy.some((f) => c.includes(f))),
    forbidden_copy,
  };
}

// ── Prompt fragment builder ─────────────────────────────────────────────────────
//
// Renders the policy into an injectable Chinese block for the detail-page planner /
// CoT system prompt. The DELIVERABLE-aware text policy (主图 vs 详情页 vs 尺寸图) is
// expressed here so all callers share ONE wording.

export interface CopyBlockOptions {
  /** Whether the user supplied real product dimensions (gates 尺寸图 numbers). */
  hasDimensions?: boolean;
}

/**
 * Build the "approved copy + text policy" block injected into the planner / system
 * prompt. When `approved_copy` is non-empty it INSTRUCTS the model to render those
 * phrases clearly as detail-page headlines/callouts (the main fix) — while keeping
 * hero text-light, gating size numbers + trust signals, and hard-blocking efficacy.
 */
export function buildCopyPolicyBlock(policy: CopyPolicy, opts: CopyBlockOptions = {}): string {
  const approved = policy.approved_copy;
  const approvedLine = approved.length
    ? approved.map((p) => `「${p}」`).join("、")
    : "（用户未提供卖点文案——本轮以产品本身为主，不要编造任何文案）";
  const forbiddenLine = policy.forbidden_copy.slice(0, 24).join("、");
  const gatedLine = policy.requires_evidence.join("、");

  return `━━ 文案与文字渲染策略（分层规则 / LAYERED COPY POLICY）━━

【允许渲染的图内文案 APPROVED COPY】（只能渲染下列文案，可作为标题/卖点/标签清晰呈现；不得自行编造清单以外的文案、数字或承诺）：
${approvedLine}

【按交付物的文字策略 PER-DELIVERABLE TEXT POLICY】：
- 主图 / 白底主图：文字最少化，产品还原优先；最多一句很短的产品名或核心卖点（取自 APPROVED COPY），不要堆叠文案。
- 详情页各 section：鼓励把 APPROVED COPY 作为醒目的中文标题/卖点/标签清晰渲染出来（这是本轮重点——不要再让画面几乎没有文字）。文字要清晰、排版自然、像真实电商详情页。
- 尺寸图：${opts.hasDimensions ? "可标注用户提供的真实尺寸数字" : "用户未提供真实尺寸，不要标注任何尺寸数字（可示意结构，不写具体数值）"}。
- 认证 / 评分 / 销量 / 退款：无凭证不得渲染（下列“需凭证词”一律不出现）。
- 食品类功效词：硬禁止（见下方禁用清单）。

【需凭证才能渲染 REQUIRES EVIDENCE（本轮无凭证 → 不得出现）】：
${gatedLine || "（无）"}

【绝对禁止渲染的文案 FORBIDDEN COPY（任何 section 都不得出现）】：
${forbiddenLine}

【场景/构图/风格自由 SOFT】：背景、构图、版式、留白、图标、配色、使用场景可自由发挥——只要产品一致、文案来自 APPROVED COPY、禁用词不出现。`;
}

// ── tiny helpers ────────────────────────────────────────────────────────────────
function truthy(v: unknown): boolean {
  return Array.isArray(v) ? v.length > 0 : typeof v === "number" ? v > 0 : v === true;
}
function dedupe(arr: string[]): string[] {
  return [...new Set(arr)];
}
