// ── Preflight compliance guard (Phase 1: LOCAL, no network) ────────────────────
//
// PURPOSE
// Chinese e-commerce / advertising law (广告法) forbids a class of claims that the
// LLM and the image model love to fabricate: fake certifications, fake ratings,
// fake sales numbers, unconditional-refund promises, competitor disparagement,
// food efficacy / medical claims, and 极限词 (absolute superlatives like 最/第一/
// 国家级/100%/纯天然). This guard scans the PROMPT / asset-spec text BEFORE the fal
// call and applies a THREE-TIER policy:
//
//   · BLOCK            — clearly illegal claims (medical/疗效, food-efficacy on
//                        food, illegal exaggeration like 100%有效/永久/根治). The
//                        caller refuses the generation with a clear Chinese error.
//   · STRIP + WARNING  — "trust signals" the law forbids UNLESS the seller has real
//                        proof: 认证 / 评分 / 销量 / 好评率 / 退款承诺 / 竞品对比 /
//                        100%-ingredient·material claims. With NO matching evidence
//                        they are removed from the prompt (so they never render) and
//                        reported in `issues` — generation CONTINUES with the safe
//                        version, never a whole-image fail.
//   · ALLOW            — the SAME signal is kept (not stripped) when the caller
//                        provides matching `verified_*` evidence (the seller proved
//                        it). v1 frontends send no evidence → everything unverified
//                        → STRIP; the mechanism is built for the frontend to feed
//                        evidence later and have legitimate claims pass through.
//
// Phase 1 is deliberately LOCAL: keyword + regex only, zero network. It is tuned
// for LOW false-positives — a valid generation must not break. Anything ambiguous
// is left alone. (A future Phase 2 could add a network retrieval / LLM judge.)
//
// REUSE, DON'T DUPLICATE: this is the single source for compliance scanning. It is
// wired into generate-stream, generate-detail-page (per-section), the video routes
// (veo3 / seeddance / ark) and the agent tools. Never re-implement the regexes.

export type ComplianceSeverity = "block" | "strip";

export interface ComplianceViolation {
  type: string;          // machine-readable category, e.g. "fake-certification"
  match: string;         // the literal text that tripped the rule (for logging)
  severity: ComplianceSeverity;
}

/**
 * One reportable compliance issue surfaced to the client. STRIP issues tell the
 * UI "this info was removed and why" (so the user can upload proof to keep it);
 * BLOCK issues explain why generation was refused. `reason` is Chinese, UI-ready.
 */
export interface ComplianceIssue {
  type: string;
  match: string;
  severity: ComplianceSeverity;
  reason: string;        // Chinese, end-user readable
}

export interface PreflightResult {
  ok: boolean;                        // true when there are NO "block" violations
  violations: ComplianceViolation[];  // all findings (block + strip)
}

/**
 * Seller-provided proof that unlocks otherwise-forbidden trust signals (the ALLOW
 * tier). Empty / absent → every gated signal stays unverified → STRIP. The
 * frontend doesn't send this in v1; the shape exists so it can feed proof later.
 *
 * Each field is permissive about its type so the frontend can send the most
 * natural representation (a boolean flag, a count, or a list of strings/file refs)
 * — presence-with-truthiness is what unlocks the corresponding signal.
 */
export interface Evidence {
  /** Real certifications the seller holds (names) — unlocks 认证 wording. */
  verified_certifications?: string[] | boolean;
  /** Uploaded certificate files (urls/ids) — also unlocks 认证 wording. */
  uploaded_certification_files?: string[] | boolean;
  /** Verified average rating / 好评率 — unlocks 评分·好评率 wording. */
  verified_rating?: boolean | number;
  /** Verified sales/user counts — unlocks 销量·用户数 wording. */
  verified_sales?: boolean | number;
  /** Verified refund/return terms exist — unlocks 退款·包退 wording. */
  verified_refund_policy?: boolean;
  /**
   * Free-text verified facts, e.g. "100% 枫糖浆", "30天退款", "京东自营".
   * Used to ALLOW a gated signal when the fact-card backs it (the 100% allow path).
   */
  verified_claims?: string[];
  /** Structured verified specs, e.g. "100% 棉", "304 不锈钢" — backs material/100% claims. */
  verified_specs?: string[];
  /**
   * Verified comparison data exists (real side-by-side test/spec proof vs a baseline)
   * — unlocks comparative-SUPERIORITY wording ("本品优于普通…"). A boolean flag, a
   * count, or a list of compared-attribute strings; truthy-presence is the unlock.
   * Without it, "本品 vs 普通产品" strong comparisons are STRIPped (owner ruling
   * 2026-06-23: no generic superiority comparison without evidence).
   */
  verified_comparison?: string[] | boolean;
}

export interface ComplianceOptions {
  /** Hint that the asset is a food/beverage product → enable food-efficacy bans. */
  isFood?: boolean;
  /** Seller proof that unlocks the ALLOW tier (see Evidence). Empty in v1. */
  evidence?: Evidence;
}

type Tier = "block" | "strip";

interface Rule {
  type: string;
  severity: Tier;
  /** Global regex (with /g) so we can collect every match. */
  pattern: RegExp;
  /** Only active when opts.isFood is true. */
  foodOnly?: boolean;
  /**
   * Evidence-gated rule: when TRUE this rule only fires if the seller has NO
   * matching evidence (the ALLOW tier). The predicate inspects the Evidence bag
   * and, for the 100% ingredient rule, the literal match. Returns true ⇒ proof
   * present ⇒ do NOT flag (allow the wording through).
   */
  allowedByEvidence?: (ev: Evidence, match: string) => boolean;
  /** Short Chinese reason for the `issues` report (UI-ready). */
  reason: string;
}

// ── Evidence predicates (the ALLOW tier) ───────────────────────────────────────
// Each returns true when the seller has supplied proof for this signal, so the
// matching wording is KEPT instead of stripped. Truthy-presence is the unlock.
const has = (v: unknown): boolean =>
  Array.isArray(v) ? v.length > 0 : typeof v === "number" ? v > 0 : v === true;

const hasCertEvidence = (ev: Evidence): boolean =>
  has(ev.verified_certifications) || has(ev.uploaded_certification_files);
const hasRatingEvidence = (ev: Evidence): boolean => has(ev.verified_rating);
const hasSalesEvidence = (ev: Evidence): boolean => has(ev.verified_sales);
const hasRefundEvidence = (ev: Evidence): boolean => has(ev.verified_refund_policy);
// Comparative-superiority ("本品优于普通…") is ALLOWED only when the seller supplied
// real comparison data. A dedicated `verified_comparison` field unlocks it; we also
// accept a `verified_claims` entry that itself reads as a comparison (优于/胜过/…)
// against a baseline, so a fact-card claim like "实测优于普通枫糖浆" keeps the wording.
const COMPARE_FACT_RE =
  /(优于|胜过|超过|碾压|吊打|远胜|强于|完爆|更好|不输).{0,12}?(普通|同类|市售|其他|一般)/;
const hasComparisonEvidence = (ev: Evidence): boolean =>
  has(ev.verified_comparison) ||
  (ev.verified_claims ?? []).some((f) => COMPARE_FACT_RE.test(f));

// A 100% ingredient/material claim (e.g. "100% 枫糖浆", "100% 棉") is ALLOWED only
// when a verified fact backs that exact substance. We look for a verified_claims /
// verified_specs entry that ALSO contains 100% and shares the substance token that
// followed the 100% in the prompt (so "100% 棉" isn't unlocked by "100% 枫糖浆").
const hundredPercentBackedBySpec = (ev: Evidence, match: string): boolean => {
  const facts = [...(ev.verified_claims ?? []), ...(ev.verified_specs ?? [])];
  if (!facts.length) return false;
  // The substance is the run of CJK/letters right after the 100% in `match`.
  const subj = match.replace(/^\s*100\s*%\s*/i, "").trim();
  return facts.some((f) => {
    const hasHundred = /100\s*%/.test(f);
    if (!hasHundred) return false;
    if (!subj) return true; // a bare "100%" backed by any verified 100% fact
    return f.includes(subj);
  });
};

// ── Forbidden-term vocabularies (SINGLE SOURCE) ─────────────────────────────────
// The literal terms behind the BLOCK regexes, exported so the prompt-side compiler
// (src/lib/copy-policy.ts) derives its `forbidden_copy` list from the SAME words it
// must never let the image model render — no second copy of the vocabulary to drift.
// (The regexes below remain the runtime backstop; these arrays are the human-readable
// projection of the medical + food-efficacy BLOCK sets.)
export const MEDICAL_FORBIDDEN_TERMS: readonly string[] = [
  "疗效", "药用", "医用", "临床验证", "临床证明", "治疗", "治愈", "根治", "药效",
  "消炎", "杀菌", "抗病毒", "疾病", "无副作用", "药到病除", "包治百病",
];
export const FOOD_EFFICACY_FORBIDDEN_TERMS: readonly string[] = [
  "抗氧化", "提高免疫力", "增强免疫力", "提升免疫力", "增强抵抗力", "降糖", "降血糖",
  "降血压", "降血脂", "稳血糖", "减肥", "瘦身", "燃脂", "排毒", "养生", "防癌", "抗癌",
  "延缓衰老", "抗衰老", "补肾", "壮阳", "保健功效", "滋补", "调理肠胃", "促进消化",
  "助眠", "安神", "改善疲劳",
];
// Evidence-gated trust-signal terms — render ONLY when matching evidence is present
// (the requires_evidence tier). Projection of the evidence-gated STRIP rules, for the
// copy-policy compiler. (Numeric ratings/sales are caught by regex at runtime; here we
// list the human-readable category words a planner might emit.)
export const EVIDENCE_GATED_TERMS: readonly string[] = [
  "认证", "权威认证", "官方认证", "质量认证", "有机认证", "绿色认证",
  "评分", "好评率", "五星好评", "销量第一", "热销", "月销", "累计销量",
  "无条件退款", "无理由退款", "包退包换", "假一赔十", "退款",
  "100%", "无添加", "原产地", "纯天然",
];

// ── Rule table ────────────────────────────────────────────────────────────────
// Ordering matters for the 100% rules: the efficacy-bound BLOCK pattern is listed
// BEFORE the ingredient/material STRIP pattern and consumes "100%有效" etc., so the
// strip rule's match excludes the trailing efficacy word. Keep patterns tight to
// avoid false positives on legitimate descriptive copy.
const RULES: Rule[] = [
  // ── BLOCK tier ──────────────────────────────────────────────────────────────

  // 医疗/保健暗示 / medical or therapeutic implication. BLOCK.
  {
    type: "medical-claim",
    severity: "block",
    pattern: /(疗效|药用|医用|临床验证|临床证明|治疗|治愈|根治|药效|消炎|杀菌\d*%?|抗病毒|疾病)/gi,
    reason: "医疗/疗效宣称（广告法禁止），已停止生成",
  },
  // 食品功效词 / food-efficacy + health claims — FORBIDDEN on food. BLOCK.
  // Only active when isFood. 抗氧化/提高免疫力/降糖/减肥/排毒/养生/增强免疫/降血压.
  {
    type: "food-efficacy",
    severity: "block",
    foodOnly: true,
    pattern: /(抗氧化|提高免疫力?|增强免疫力?|提升免疫力?|增强抵抗力|降糖|降血[糖压脂]|稳血糖|减肥|瘦身|燃脂|排毒|养生|防癌|抗癌|延缓衰老|抗衰老|补肾|壮阳|保健功效|滋补|调理肠胃|促进消化|助眠|安神|改善疲劳|缓解疲劳|消除疲劳)/g,
    reason: "食品/饮品功效宣称（如抗氧化、提高免疫力、减肥、排毒等，广告法禁止），已停止生成",
  },
  // 违法夸大 / illegal exaggeration absolutes that are never allowed (even with
  // "evidence") — efficacy-bound 100%, plus 永久/根治/无副作用. BLOCK.
  // NOTE: this runs before the 100%-ingredient strip rule so "100%有效" is consumed
  // here and not double-reported as a strip.
  {
    type: "illegal-exaggeration",
    severity: "block",
    pattern: /(100\s*%\s*(?:有效|治愈|治疗|减肥|瘦身|根治|安全|无效退款)|永久(?:有效|不复发|根除)?|根治|无副作用|药到病除|包治百病|100\s*%\s*纯天然)/g,
    reason: "违法夸大宣称（如100%有效、永久、根治、无副作用等），已停止生成",
  },

  // ── STRIP + WARNING tier (evidence-gated) ─────────────────────────────────────

  // 虚假认证 / fake certification, seals, association endorsements.
  // STRIP unless evidence: with real certs the wording is KEPT; otherwise the cert
  // words are removed so the image renders WITHOUT a (possibly fake) badge.
  {
    type: "fake-certification",
    severity: "strip",
    pattern: /(权威认证|官方认证|质量认证|协会认证|国际认证|绿色认证|有机认证|认证标[志章]|认证徽章|认证|CERTIFIED|CERTIFICATION)/gi,
    allowedByEvidence: hasCertEvidence,
    reason: "认证/认证标识无凭证，已移除该表述（如有真实资质可上传后保留）",
  },
  // 虚假评分 / fake ratings + 好评率. STRIP unless evidence.
  // "4.9★", "五星好评", "4.8星", "97%好评率".
  {
    type: "fake-rating",
    severity: "strip",
    pattern: /(\d(?:\.\d+)?\s*[★星]|[一二三四五]星好评|五星好评|好评率\s*\d*%?|差评率|超高好评|\d+%\s*好评)/gi,
    allowedByEvidence: hasRatingEvidence,
    reason: "评分/好评率无凭证，已移除该表述（如有真实数据可提供后保留）",
  },
  // 虚假销量 / fake sales + user/review counts. STRIP unless evidence.
  // "50000+用户", "已售10万+", "5万+评价", "月销1000".
  {
    type: "fake-sales",
    severity: "strip",
    pattern: /(\d[\d,]*\s*万?\+?\s*(?:用户|人下单|人付款|人加购|评价|销量|复购|回购)|已售\s*\d|月销\s*\d|累计销量|销量突破|热销\s*\d[\d,]*)/gi,
    allowedByEvidence: hasSalesEvidence,
    reason: "销量/用户数无凭证，已移除该表述（如有真实数据可提供后保留）",
  },
  // 退款承诺 / refund & return promises. STRIP unless evidence.
  // "30天无条件退款", "7天包退", "无理由退款", "假一赔十".
  {
    type: "refund-promise",
    severity: "strip",
    pattern: /(无条件退[款货]|无理由退[款货]|\d+\s*天(?:内)?(?:包?退[款货]?|退款|退货)|包退包换|假一赔[十三百]|七天无理由)/gi,
    allowedByEvidence: hasRefundEvidence,
    reason: "退款承诺无凭证，已移除该表述（如有真实售后条款可提供后保留）",
  },
  // 竞品贬损 / competitor disparagement + placeholder competitors. STRIP (always —
  // there is no evidence that makes disparaging a named competitor lawful).
  // "竞品A", "竞品B", "竞品✗", "劣于", "秒杀同行", "吊打同行/对手".
  // NOTE: bare 吊打/远胜 are intentionally bound to a 同行/同类/对手 target here so
  // they don't double-fire on a generic-baseline superiority phrase like
  // "本品远胜普通枫糖浆" — that case is owned by the evidence-gated
  // `unverified-comparison` rule below (which CAN be kept when proof is supplied).
  {
    type: "competitor-disparagement",
    severity: "strip",
    pattern: /(竞品\s*[A-Za-zＡ-Ｚ\d一二三四五]|竞品[^一-龥]*[✗xX×]|碾压同行|秒杀同行|吊打(?:同[行类业]|对手|竞品)|远胜同[行类业]|劣于|不如其他)/gi,
    reason: "竞品贬损/对比已移除该表述（广告法禁止贬低同行）",
  },
  // 无证据对比优势 / unverified comparative-superiority against a generic/category
  // baseline (NOT a named competitor — that's handled above). Owner ruling 2026-06-23:
  // even "本品 vs 普通产品" strong superiority must NOT appear without evidence.
  // STRIP unless verified_comparison (or a comparison-shaped verified_claims entry).
  // Two structures, both REQUIRING a baseline noun so plain self-description like
  // "口感更柔软" (no 普通/同类/市售 baseline) is NOT a match → low false-positives:
  //   (a) (本品|我们|…)…(优于|胜过|更好|不输|…)…(普通|同类|市售|其他|一般)(产品|品牌|品类)?
  //   (b) (对比|相比|比)(普通|同类|市售|一般)…(更|强|优|好)…  ("比普通枫糖浆更…")
  // Gaps are bounded inside one sentence ([^。！？\n]{0,N}?) so the match can't span
  // unrelated clauses. The literal matched span is what gets stripped from the prompt.
  {
    type: "unverified-comparison",
    severity: "strip",
    pattern:
      /(?:本品|本款|本产品|我们的?|该产品)[^。！？\n]{0,14}?(?:优于|胜过|超过|碾压|吊打|远胜|强于|完爆|更好|不输)[^。！？\n]{0,14}?(?:普通|同类|市售|其他|一般)(?:产品|品牌|品类|[一-龥]{1,4})?|(?:对比|相比|比)\s*(?:普通|同类|市售|一般)(?:产品|品牌|品类|[一-龥]{0,4})?[^。！？\n]{0,14}?(?:更[一-龥]|强出?|优出?|胜出)/g,
    allowedByEvidence: hasComparisonEvidence,
    reason: "无证据的对比优势宣称已移除（如有真实对比数据可提供后保留）",
  },
  // 100% 成分·材质声明 / ingredient·material 100% claim. STRIP unless a verified
  // fact backs that exact substance (then it's KEPT, e.g. "100% 枫糖浆" with proof).
  // Efficacy-bound 100% (100%有效…) is already BLOCKED above, so this only catches
  // a substance claim like "100% 纯", "100% 棉", "100% 枫糖浆", "100% 不锈钢".
  {
    type: "absolute-100",
    severity: "strip",
    pattern: /100\s*%\s*[一-龥A-Za-z]{0,8}/g,
    allowedByEvidence: hundredPercentBackedBySpec,
    reason: "“100%”成分/材质声明无凭证，已移除“100%”（如属实可在成分卡注明后保留）",
  },
  // 其他极限词 / other absolute superlatives forbidden by 广告法. STRIP (very common
  // in copy, so strip rather than block to keep false-positive cost low).
  // 最/第一/顶级/国家级/纯天然/绝对/唯一/首选/全网最低. (100% handled by the rules above.)
  {
    type: "superlative",
    severity: "strip",
    pattern: /(最[一-龥]|第一(?:品牌|名)?|顶级|国家级|国家?级品牌|纯天然|绝对|独一无二|唯一|首选|全网最[低好]|世界级|宇宙级|史上最)/g,
    reason: "极限词已移除（广告法禁止“最/第一/国家级/纯天然”等绝对化用语）",
  },
];

/**
 * Scan prompt / asset-spec text for compliance violations. LOCAL only — no network.
 * Returns ok=false when any BLOCK-severity violation is present.
 *
 * Evidence-gated STRIP rules are skipped (their wording is ALLOWED) when the
 * caller supplies matching `evidence`, so legitimate, proven claims pass through.
 */
export function preflightCompliance(text: string, opts: ComplianceOptions = {}): PreflightResult {
  const violations: ComplianceViolation[] = [];
  if (!text || !text.trim()) return { ok: true, violations };
  const evidence = opts.evidence ?? {};

  for (const rule of RULES) {
    if (rule.foodOnly && !opts.isFood) continue;
    // Fresh lastIndex each rule (patterns are /g and shared).
    rule.pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((m = rule.pattern.exec(text)) !== null) {
      const matched = m[0];
      // ALLOW tier: seller has matching proof for this exact signal → don't flag.
      if (rule.allowedByEvidence && rule.allowedByEvidence(evidence, matched)) {
        if (m.index === rule.pattern.lastIndex) rule.pattern.lastIndex++;
        continue;
      }
      // De-dupe identical matches per rule to keep the report compact.
      if (!seen.has(matched)) {
        seen.add(matched);
        violations.push({ type: rule.type, match: matched, severity: rule.severity });
      }
      // Guard against zero-width matches looping forever.
      if (m.index === rule.pattern.lastIndex) rule.pattern.lastIndex++;
    }
  }

  const ok = !violations.some((v) => v.severity === "block");
  return { ok, violations };
}

/**
 * Apply the compliance policy to a prompt before generation:
 *   · STRIP-severity matches are removed from the returned `text` (so they never
 *     get rendered as in-image text), and reported in `stripped` + `issues`.
 *   · BLOCK-severity matches are reported in `blocked` + `issues`; the caller
 *     should refuse the generation and surface `errorMessage` (Chinese).
 *
 * `issues` is the client-facing list (Chinese reasons) the routes forward over SSE
 * / JSON so the UI can tell the user exactly what was removed (and that they may
 * upload proof to keep it). This is the function the routes call. It logs nothing
 * itself — the caller logs with route context — but returns everything to log+decide.
 */
export interface ApplyComplianceResult {
  text: string;                       // prompt with strip-violations removed
  ok: boolean;                        // false if any block-violation present
  blocked: ComplianceViolation[];
  stripped: ComplianceViolation[];
  issues: ComplianceIssue[];          // client-facing (Chinese reasons), block + strip
  errorMessage?: string;              // Chinese, populated when !ok
}

export function applyCompliance(text: string, opts: ComplianceOptions = {}): ApplyComplianceResult {
  const { ok, violations } = preflightCompliance(text, opts);
  const blocked = violations.filter((v) => v.severity === "block");
  const stripped = violations.filter((v) => v.severity === "strip");

  let out = text;
  for (const v of stripped) {
    // Remove every occurrence of the offending literal. Collapse leftover double
    // spaces / dangling punctuation lightly so the prompt stays readable.
    out = out.split(v.match).join("");
  }
  out = out.replace(/[ \t]{2,}/g, " ").replace(/\s+([，。、；：!！?？])/g, "$1");

  // Build the client-facing issue list (one Chinese reason per rule type that fired).
  const reasonByType = new Map(RULES.map((r) => [r.type, r.reason]));
  const issues: ComplianceIssue[] = violations.map((v) => ({
    type: v.type,
    match: v.match,
    severity: v.severity,
    reason: reasonByType.get(v.type) ?? "存在合规风险",
  }));

  const errorMessage = ok ? undefined : buildBlockMessage(blocked);

  return { text: out, ok, blocked, stripped, issues, errorMessage };
}

function buildBlockMessage(blocked: ComplianceViolation[]): string {
  const types = new Set(blocked.map((b) => b.type));
  const reasons: string[] = [];
  if (types.has("medical-claim")) reasons.push("医疗/疗效宣称");
  if (types.has("food-efficacy")) reasons.push("食品功效/保健宣称（如抗氧化、提高免疫力、减肥、排毒等）");
  if (types.has("illegal-exaggeration")) reasons.push("违法夸大用语（如100%有效、永久、根治、无副作用等）");
  const detail = reasons.length ? reasons.join("、") : "违规宣传内容";
  return `内容包含合规风险，已停止生成：${detail}。请去除相关表述，或仅在你拥有真实资质/数据时再添加。`;
}

// ── Server-side food auto-detect ────────────────────────────────────────────────
//
// The food-efficacy ban must DEFAULT ON without any frontend dependency. This is
// the single source the routes call to resolve `isFood` from whatever they know
// (product title / description / prompt + an optional `category`). A future
// frontend `category` field is honored when present but NEVER required for v1.

// Category strings that unambiguously mean food/beverage.
const FOOD_CATEGORIES = new Set([
  "food", "beverage", "drink", "snack", "grocery",
  "食品", "饮品", "饮料", "零食", "生鲜", "保健食品",
]);

// Keyword list (owner-provided + sensibly expanded, incl. the test products).
// Matched as substrings against title/desc/prompt. Kept tight to avoid false
// positives on non-food copy.
const FOOD_KEYWORDS_ZH = [
  "枫糖浆", "糖浆", "蜂蜜", "果汁", "饮料", "饮品", "食品", "零食", "茶叶", "茶",
  "咖啡", "饼干", "调味品", "调料", "酱油", "食用油", "保健食品", "面包", "糕点",
  "蛋糕", "巧克力", "糖果", "牛奶", "酸奶", "奶粉", "坚果", "干果", "白酒", "红酒",
  "啤酒", "果酒", "米", "面粉", "麦片", "燕麦", "咖啡豆", "果脯", "蜜饯", "海参",
  "罐头", "速食", "方便面", "矿泉水", "纯净水", "气泡水", "饮用水",
];
const FOOD_KEYWORDS_EN = [
  "food", "drink", "beverage", "snack", "tea", "coffee", "honey", "juice",
  "syrup", "maple", "candy", "chocolate", "bread", "cookie", "biscuit",
  "supplement", "milk", "yogurt", "yoghurt", "wine", "beer", "nut", "nuts",
  "cereal", "oat", "sauce", "seasoning", "grocery", "edible",
];

/**
 * Resolve whether a product is food/beverage from any text the route has, plus an
 * optional explicit `category`. Returns true on a category match OR a keyword hit.
 *
 * Routes call this to DEFAULT the food-efficacy ban ON server-side — they must NOT
 * rely on `body.isFood` alone (that stays an optional override). `category` is
 * future-proofing: honored if the frontend sends it, never required.
 */
export function detectFood(text?: string | null, category?: string | null): boolean {
  const cat = (category ?? "").trim().toLowerCase();
  if (cat && FOOD_CATEGORIES.has(cat)) return true;

  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return false;
  if (FOOD_KEYWORDS_EN.some((k) => t.includes(k))) return true;
  // Chinese keywords are case-insensitive already; test against the original text
  // too in case of full-width forms (toLowerCase leaves CJK unchanged, so `t` is fine).
  if (FOOD_KEYWORDS_ZH.some((k) => t.includes(k))) return true;
  return false;
}

/**
 * Convenience: resolve the final `isFood` for a route, combining the server-side
 * auto-detect with an explicit `body.isFood` override (override can only force ON,
 * never force off — we never silently disable the food ban). One helper so every
 * route resolves `isFood` IDENTICALLY and threads the SAME value downstream.
 */
export function resolveIsFood(
  text?: string | null,
  category?: string | null,
  override?: unknown,
): boolean {
  if (override === true) return true;
  return detectFood(text, category);
}
