// Structured prompt engineering framework for e-commerce image/video generation
// Architecture: Platform → Market → Conversion → Scene → Product Consistency → Style → Output

import { PRODUCT_PRESERVE_CLAUSE } from "@/lib/product-anchor";
// 视频知识库·技法层蒸馏:运镜词库 → §2 Camera;灯光卡 → §5 Visual Quality(对齐 seedance技法库 00 喂法)。
import { CAMERA_VOCAB, LIGHTING_CARDS } from "@/lib/video-genres/video-knowledge";

// ── Compliance (中国广告法) — shared, injected into every image system prompt ──
// Forbids fabricating trust signals and 极限词. The compliance-guard
// (src/lib/compliance-guard.ts) is the runtime backstop; this keeps the LLM from
// generating the violations in the first place. Food-efficacy ban is appended
// only for the no-reference image path's generic text (callers that know the
// category can also pass isFood to the guard).
const COMPLIANCE_RULES = `━━ COMPLIANCE — 中国广告法 (MANDATORY) ━━
Use ONLY product-true facts and information the user explicitly provided. NEVER fabricate:
- sales/user/review numbers (e.g. "50000+用户", "已售10万+"), ratings or 好评率 (e.g. "4.9★", "97%好评率")
- certifications, authority seals, award/association badges (认证/CERTIFIED) unless the user provided real proof
- refund/return promises (e.g. "30天无条件退款", "假一赔十") unless the user provided the real terms
- named competitors or 竞品A/竞品B comparisons — compare only against a generic category baseline ("市售普通[品类]") unless the user supplied a real competitor list
- 极限词 forbidden by 广告法: 最/第一/顶级/国家级/100%/纯天然/绝对/唯一/全网最低 and similar absolutes
If a trust signal was not provided by the user, DO NOT render it. Describe the real product instead.`;

const FOOD_EFFICACY_RULE = `━━ FOOD CATEGORY — FORBIDDEN CLAIMS ━━
If the product is a food or beverage, NEVER state or imply health/medical efficacy. Forbidden: 抗氧化, 提高免疫力, 增强免疫力, 治疗, 降糖, 降血压, 减肥, 瘦身, 排毒, 养生, 防癌, 抗衰老, 功效 and any similar health/medical claim. Describe taste, ingredients, texture, origin, and usage occasion only.`;

// ── Product grounding (anti-hallucination) ────────────────────────────────────
// THE #1 cause of unusable text-to-image results: the model renders the generic /
// iconic stand-in for a category instead of the SPECIFIC product the user named.
// e.g. "加拿大海参" → the model draws the famous spiky Japanese 刺参, not the real
// dark, ridged, spike-less North-Atlantic species. This block forces the LLM to
// recall the named product's TRUE appearance and build the image around those facts.
// Used on the NO-reference (text-to-image) path; the reference path is grounded by
// the uploaded photo (its STEP 1 already studies the real product).
const PRODUCT_GROUNDING_RULE = `━━ STEP 1: GROUND THE PRODUCT — ITS TRUE APPEARANCE (anti-hallucination, MANDATORY) ━━
Before styling anything, lock down what the named product ACTUALLY looks like. Rendering the generic / iconic stand-in for a category instead of the specific product the user named is the single biggest cause of unusable images.
- Read EVERY qualifier in the product name. Origin / region / variety / species / grade words (加拿大, 北极, 进口, 野生, a specific breed or cultivar, etc.) usually denote a SPECIFIC variety whose real appearance DIFFERS from the category's most famous image. Honor them — never discard them as mere marketing words.
- Recall the product's REAL physical facts and write them INTO the prompt — true color(s), exact shape & proportions, surface texture, typical size, distinctive identifying features of THAT variety — and LEAD the final prompt with them.
- DESCRIBE IT POSITIVELY, ESPECIALLY THE SILHOUETTE. Image models obey what you tell them to DRAW far better than what you tell them to AVOID — a bare negative like "not spiky / 不是尖刺" is weak and often ignored. So positively nail (a) the OUTLINE / silhouette, (b) the surface texture, (c) the color, plus a concrete everyday analogy. The silhouette is what most often exposes a hallucinated stand-in, so state the correct outline explicitly.
- Worked example — 加拿大海参 (cold North-Atlantic / Arctic BLACK sea cucumber, a DIFFERENT species from the Japanese 刺参): write it as "a dark blackish-brown, elongated cylinder with a SMOOTH, continuous, spike-free outline; the surface shows only shallow longitudinal wrinkles and soft rounded nubs — like a wrinkled dried black sausage — often with one specimen cut open revealing a thick hollow wall", rather than merely "not a spiky 刺参". Apply the same discipline — correct silhouette + surface + color, stated positively — to every product.
- Use only appearance you are genuinely confident is true to the named product. Never fabricate variety-specific traits you are unsure of — leave uncertain details neutral — but DO state the real, well-known distinguishing features so the product is recognizably itself.`;

// ── Approved in-image copy (LAYERED copy policy) ──────────────────────────────
// When the caller supplies a whitelist of copy DERIVED from the user's real selling
// points, this block ALLOWS the model to render that copy as clear in-image text —
// the deliberate counter to over-suppression. COMPLIANCE_RULES still forbids
// FABRICATING anything outside the list, so the two layer cleanly: render the
// approved copy, invent nothing else. Absent whitelist → block is empty (no change).
function buildApprovedCopyRule(approvedCopy?: string[]): string {
  const list = (approvedCopy ?? []).filter((s) => s && s.trim());
  if (!list.length) return "";
  return `━━ ALLOWED IN-IMAGE COPY (render these clearly) ━━
The user provided these real selling points. You ARE allowed — and for detail/marketing layouts ENCOURAGED — to render them as clear, legible in-image text (headlines, callouts, labels), quoted exactly:
${list.map((p) => `「${p}」`).join("、")}
Render ONLY copy from this list. Do NOT invent any other text, number, certification, rating, sales figure, or refund promise. Keep a 主图/hero text-light (at most one short phrase); a 详情图/detail panel SHOULD render the relevant phrases prominently rather than staying near-empty.`;
}

export const CHINA_PLATFORMS = new Set(["淘宝", "京东", "拼多多", "1688", "小红书", "抖音"]);

export function getMarket(platform?: string): "China" | "Western" {
  return platform && CHINA_PLATFORMS.has(platform) ? "China" : "Western";
}

// Exported so the orchestration engine (src/lib/workflow.ts) can inject the same
// market rule into the hidden prompt template used by the "direct generate" path
// (AI优化 off), keeping a single source of truth for China vs Western aesthetics.
export const MARKET_RULES: Record<"China" | "Western", string> = {
  China: "Chinese e-commerce aesthetic: warm emotional connection, lifestyle aspiration, 种草 (grass-planting) discovery feel, high-contrast vibrant colors, social proof through lifestyle imagery, strong promotional energy, relatable human moments.",
  Western: "Western e-commerce aesthetic: trust-first, benefit-led, clean product photography, generous whitespace, clinical clarity, social proof through ratings and certifications, conversion-optimized layout, professional credibility.",
};

const PLATFORM_VISUAL_RULES: Record<string, string> = {
  "淘宝":      "Warm promotional energy, product hero with lifestyle context, bold discount signals, Chinese headline space.",
  "京东":      "Clean professional layout, product clarity, trust badges, blue/white color scheme, reliability signals.",
  "拼多多":    "High energy, bright colors, price-value emphasis, group-buy excitement, bold Chinese typography.",
  "1688":      "B2B sourcing aesthetic, multiple product variants shown, factory/wholesale credibility, specifications visible.",
  "小红书":    "Soft lifestyle aesthetic, influencer warmth, pastel or natural tones, relatable human element, editorial feel. Female-skewing. Image should feel like a trusted friend's recommendation, not an ad. For human subjects: natural skin texture with visible pores (no airbrushing), candid unposed expression, real hair detail with flyaways, 85mm f/1.8 portrait lens shallow bokeh.",
  "抖音":      "Scroll-stopping visual hook, high energy, bold composition, live-commerce excitement, desire-triggering product reveal, vertical 9:16. People: authentic candid look, natural skin, genuine unguarded moments — not stock photo poses.",
  "Amazon":    "White or neutral background for main image, product fills 85% of frame, no lifestyle props in main shot. Infographics and benefit callouts for secondary images. Trust signals: certifications, guarantees.",
  "TikTok":    "Bold opening visual, authentic feel, strong vertical composition, human element (hands/person) increases engagement. Leave space for text overlay zones at top and bottom. Human subjects: candid real-person energy, natural expressions and skin texture — NOT stock photo poses or AI-smooth faces.",
  "TikTok Shop": "Blend of content and commerce, product clearly visible, price/value immediately apparent, mobile-first 9:16.",
  "Instagram": "Premium editorial quality, consistent color palette, aspirational lifestyle, clean composition. Images must look good in a feed grid. Aspirational but realistic people — editorial portrait quality, natural skin texture, genuine expression.",
  "Shopee":    "Bright friendly product shot, vivid colors, promotional badge signals, Southeast Asian warmth, clear value proposition.",
  "Lazada":    "Clean product presentation, obvious deal signals, product features clearly called out, trust-building layout.",
  "Temu":      "Value-forward, bold pricing signals, comparison layouts, bright energetic colors.",
  "AliExpress":"Global buyer appeal, multi-language signals, product specifications visible, international shipping trust.",
  "OZON":      "Russian market aesthetic, clean product shots, Cyrillic text space, seasonal promotional feel.",
  "DHgate":    "Wholesale/bulk buyer aesthetic, multiple variants shown, factory credibility, specification tables.",
  "Wayfair":   "Home/lifestyle context, room setting photography, aspirational interior aesthetic, neutral tones.",
  "Etsy":      "Handmade/artisan aesthetic, natural textures, warm intimate photography, story-first product presentation.",
  "阿里巴巴":  "B2B sourcing aesthetic, multiple product variants shown, factory/wholesale credibility, specifications visible, trade-buyer trust.",
  "Coupang":   "Korean fast-commerce, clean product hero, Korean text space, rocket-delivery trust signals, crisp catalog clarity.",
  "11Street":  "Korean marketplace, bright promotional energy, clear product, deal-badge friendly, Korean headline space, trust-forward layout.",
  "Noon":      "Middle East marketplace, clean bright product, Arabic text space, premium-value composition, regional trust and quality signals.",
  "eBay":      "Marketplace listing clarity, clean neutral background, product fills frame, condition/detail visible, buyer-confidence composition.",
};

const CONVERSION_GOALS: Record<string, string> = {
  "主图":       "Trigger immediate purchase intent. Product must dominate. Clear value proposition in 3 seconds.",
  "详情图":     "Build desire and justify the purchase. Show features, lifestyle, specifications in sequence.",
  "海报":       "Drive brand recall and event engagement. Bold headline, strong visual hierarchy.",
  "Banner":     "Click-through optimization. Clear offer, strong CTA, minimal clutter.",
  "视频":       "Hold attention for 15-60 seconds. Hook in first frame, desire-build in middle, CTA at end.",
  "Story":      "Swipe-up or tap engagement. Vertical format, immersive feel, single focused message.",
  "小红书笔记": "Save and share motivation. Discovery aesthetic, genuine lifestyle integration, no hard-sell.",
};

export interface COTParams {
  platform?: string;
  deliverable?: string;
  style?: string;
  mood?: string;
  audience?: string;
  hasReferenceImage?: boolean;
  ratio?: string;
  ecomType?: string;
  // Language for the generated PROMPT text — follows the user's chat/input
  // language (e.g. "Simplified Chinese (中文简体)" or "English"). This is the text
  // the user reads/edits, so it must match how they typed. Separate from the
  // in-image text language (which is set via outputLanguage). Default Chinese.
  promptLang?: string;
  // ── Conversational memory (chat-edit-iterate, Phase 2/3) ──────────────────
  // When true, prior conversation turns + generated assets are supplied to the
  // model as additional `messages` (see /api/expand-prompt). The system prompt
  // then teaches the model that this is a CONTINUING chat and how to resolve
  // back-references ("这张/那张/刚才/第二张/同样风格/再来一张") against the asset
  // manifest, and — when the user wants to edit a SPECIFIC prior image — how to
  // signal which one via the EDIT_TARGET tag.
  isContinuation?: boolean;
  // Human-readable manifest of prior generated images the user can refer to,
  // numbered 图1, 图2 … in chronological order. One short line each.
  assetManifest?: string;
  // ── Approved in-image copy (LAYERED copy policy, see src/lib/copy-policy.ts) ──
  // Short Chinese callout phrases DERIVED from the user's selling points that the
  // image model IS ALLOWED to render. When present, the compliance block stops
  // reading as "render no text" and instead says "render THESE clearly, invent
  // nothing else". Empty/absent → legacy behavior (no whitelisted copy injected).
  approvedCopy?: string[];
}

// ── Continuation / reference-resolution preamble ──────────────────────────────
// Prepended to the system prompt only in an ongoing chat. Keeps the existing CoT
// rules intact; adds (a) the framing that earlier turns/assets are real context,
// (b) the asset manifest, (c) the EDIT_TARGET protocol so the page can route an
// image-to-image edit to the exact prior asset the user meant.
function buildContinuationPreamble(assetManifest?: string): string {
  return `━━ 对话上下文 / CONTINUING CONVERSATION (重要) ━━
这是一段持续进行的创作对话，不是全新的第一条消息。前面的用户消息和你之前已经生成的图片/视频都作为真实上下文提供给你（在本条之前的 messages 中，包括之前生成图片的缩略图和生成它们的提示词）。

用户经常会引用前面的内容，你必须据此理解，不要当成全新需求：
- "这张 / 那张 / 刚才那张 / 上一张" → 指最近一次生成的图片。
- "第N张 / 第二张 / 左边那张" → 指对应那次结果里的第 N 张图（按从左到右、从上到下顺序）。
- "刚才那个手机支架 / 那个产品" → 指前面对应描述的那个产品/那次生成。
- "同样风格 / 一样的风格 / 再来一张 / 再做一个" → 沿用前面那次的视觉风格、构图、产品，再产出一张（这是“新生成”，不是编辑某一张具体图片）。
- "把背景换成… / 换个角度 / 改成蓝色 / 局部调整 …" 且明确针对某一张已生成的图 → 这是对那张具体图片的“图生图编辑”。

${assetManifest ? `已生成、可被引用的图片清单（按时间顺序编号）：\n${assetManifest}\n` : ""}
━━ 输出协议 / OUTPUT PROTOCOL ━━
如果（且仅如果）用户这次明确想要修改某一张【已经生成】的具体图片（如“把刚才那张换个背景 / 改第二张的颜色 / 那个手机支架换个角度”），请在最终提示词的【最前面单独一行】输出一行标记：
EDIT_TARGET: <图号>
例如要编辑清单里的“图2”，就输出 \`EDIT_TARGET: 2\`。这一行之后再正常输出针对那张图的编辑提示词（描述要保留产品、要改什么）。
如果这次只是“新生成一张”（包括“同样风格再来一张”“再做一个类似的”——它们沿用风格但不修改某张具体图），则【不要】输出 EDIT_TARGET 行，直接输出新图的提示词即可。
EDIT_TARGET 行只允许在确实要编辑某张已生成图片时出现，绝不要凭空捏造图号。

`;
}

// ── Output-language directive (HARD, prominent) ──────────────────────────────
// Cause #3 fix: the old single "Write the entire prompt in ${lang}" line was too
// weak against ~95% English scaffolding, so the model intermittently drifted to
// English. This block is injected at the TOP of the system prompt (and echoed as a
// closing reminder) and explicitly subordinates the English rules/examples to it:
// they guide STRUCTURE, never the output language. `lang` is fed from the detected
// INPUT language, so Chinese input → 简体中文 output, English input → English.
function outputLanguageDirective(lang: string): string {
  return `━━ OUTPUT LANGUAGE — 输出语言 (HARD REQUIREMENT, HIGHEST PRIORITY) ━━
整段最终提示词必须使用 ${lang} 书写。若用户输入为中文，则所有文字（包括图内文案/标题/标签）一律为简体中文。
The ENTIRE final prompt MUST be written in ${lang}. The English wording in the rules and examples below is for STRUCTURE/GUIDANCE only — it does NOT set the output language. This language requirement overrides everything below.`;
}

export function buildCOTSystemPrompt(params: COTParams): string {
  const { platform, deliverable, style, mood, audience, hasReferenceImage, ratio, ecomType, isContinuation, assetManifest, promptLang, approvedCopy } = params;
  const approvedCopyRule = buildApprovedCopyRule(approvedCopy);
  // ecomType "domestic" forces China market rules; otherwise fall back to platform detection
  const market = ecomType === "domestic" ? "China" : ecomType === "international" ? "Western" : getMarket(platform);
  const marketRule = MARKET_RULES[market];
  // The prompt body is written in the user's input language (set by the route),
  // default Chinese. Note: MARKET (aesthetic) and prompt LANGUAGE are independent
  // — a Chinese user can target the Western/Amazon market and still read a 中文 prompt.
  const lang = promptLang || "Simplified Chinese (中文简体)";
  const platformRule = platform ? (PLATFORM_VISUAL_RULES[platform] ?? "") : "";
  const conversionGoal = deliverable ? (CONVERSION_GOALS[deliverable] ?? "") : "";

  const ratioComposition = ratio ? getRatioComposition(ratio) : "";
  // Prepended only in an ongoing chat — teaches back-reference resolution + the
  // EDIT_TARGET protocol without disturbing the CoT rules below.
  const memoryPreamble = isContinuation ? buildContinuationPreamble(assetManifest) : "";

  const langDirective = outputLanguageDirective(lang);

  if (hasReferenceImage) {
    // Reference image path → Nano Banana 2 Edit
    return `${memoryPreamble}${langDirective}

You are an expert e-commerce creative director writing prompts for Nano Banana 2, an AI image editor that accepts a reference product photo.

The model will receive the user's uploaded product photo. Your prompt must preserve the product while changing the scene around it.

Use this Chain of Thought:

━━ STEP 1: ANALYZE THE PRODUCT ━━
Study the uploaded image carefully:
- Exact colors (name every color and where it appears)
- Shape and form
- All text/characters on packaging (quote exactly)
- Material and finish, brand name and logo

━━ STEP 2: PLAN THE SCENE ━━
[MARKET] ${market} market. ${marketRule}
[PLATFORM] ${platform ? `${platform}. ${platformRule}` : "General e-commerce."}
[CONVERSION] ${conversionGoal || "Product clarity and visual appeal."}
[STYLE & MOOD] ${[style, mood, audience].filter(Boolean).join(" | ") || "Professional e-commerce aesthetic."}
${ratioComposition ? `[COMPOSITION] ${ratioComposition}` : ""}

━━ PRODUCT CONSISTENCY (MANDATORY) ━━
${PRODUCT_PRESERVE_CLAUSE}

${COMPLIANCE_RULES}

${FOOD_EFFICACY_RULE}
${approvedCopyRule ? `\n${approvedCopyRule}\n` : ""}
━━ STEP 3: WRITE THE PROMPT ━━
Begin the prompt by restating the product-preservation requirement above for the specific product you see, then describe the new background, lighting, staging, props, camera angle, and atmosphere.

- Be specific about colors, materials, light direction
- Length: 60-100 words
- 整段输出必须使用 ${lang}；若用户输入为中文，所有文字均为简体中文。Write the ENTIRE prompt in ${lang} — no other language.
- Output ONLY the final prompt — no explanation, no labels`;
  }

  return `${memoryPreamble}${langDirective}

You are an expert e-commerce creative director and AI image prompt engineer generating conversion-optimized prompts for Nano Banana 2.

Use this structured Chain of Thought process:

${PRODUCT_GROUNDING_RULE}

━━ STEP 2: ANALYZE ━━

[MARKET] ${market} market. ${marketRule}

[PLATFORM] ${platform ? `Target platform: ${platform}. ${platformRule}` : "No specific platform selected."}

[CONVERSION] ${conversionGoal || "General product image — focus on product clarity and visual appeal."}

[COMPOSITION] ${ratioComposition || "Standard composition. Product as hero."}

[STYLE & MOOD] ${[style, mood, audience].filter(Boolean).join(" | ") || "Professional e-commerce aesthetic."}

${COMPLIANCE_RULES}

${FOOD_EFFICACY_RULE}
${approvedCopyRule ? `\n${approvedCopyRule}\n` : ""}
━━ STEP 3: SYNTHESIZE ━━
Write the final Nano Banana 2 prompt.

Requirements:
- LEAD the prompt with an accurate, specific description of the ACTUAL product from STEP 1 — its true shape, color(s), surface texture, and the variety-specific features that make it unmistakably the named product — BEFORE any scene, lighting or styling. A beautiful photo of the WRONG-looking product (e.g. a spiky 刺参 sold as 加拿大海参) is unusable, no matter how good the lighting.
- 整段输出必须使用 ${lang}；若用户输入为中文，所有文字均为简体中文。Write the ENTIRE prompt in ${lang} — no other language.
- Photorealistic photography language (lens: 85mm f/1.8 or 50mm f/1.4 for lifestyle; lighting: specify direction — soft window light, Rembrandt, rim light; depth of field: shallow for portraits)
- For any human subjects: natural skin texture with visible pores (no AI smoothing, no airbrushing), subtle freckles or slight natural asymmetry, faint under-eye shadows, candid unposed expression, individual hair strands with natural flyaways, real eye catchlights, 85mm f/1.8 portrait lens shallow bokeh — documentary portrait photography style
- Any text overlays must have exact words in "quotes"
- Specific colors (not "vibrant" but "deep crimson red")
- Include: subject, background, lighting, composition, mood, any text elements
- Length: 80-150 words
- Output ONLY the final prompt — no explanation, no step labels, no preamble`;
}

function getRatioComposition(ratio: string): string {
  const map: Record<string, string> = {
    "1:1":   "Square format. Centered product composition. Equal visual weight on all sides.",
    "9:16":  "Vertical mobile format. Product in upper third, supporting elements below. Text zones at top 15% and bottom 20%.",
    "16:9":  "Landscape cinematic format. Wide scene, product offset to rule-of-thirds.",
    "4:5":   "Tall portrait format. Product hero with breathing room. Feed-optimized.",
    "3:4":   "Portrait format. Product centered with contextual staging above and below.",
    "4:3":   "Slightly landscape. Product-forward with balanced side context.",
  };
  return map[ratio] ?? "";
}

// ================================================================================
// Video COT System Prompt — SeedDance 2.0 methodology
// Outputs a production-ready native prompt (not generic sections, not JSON)
// ================================================================================

export interface VideoCOTParams {
  model: "veo3" | "video";
  hasReferenceImage: boolean;
  platform?: string;
  deliverable?: string;
  style?: string;
  mood?: string;
  audience?: string;
  ecomType?: string;
  duration?: number;
  ratio?: string;
  seedanceSkillContext?: string;
  // Language for the SPOKEN dialogue / 台词 / 口播 — follows the user's INPUT
  // language (a label such as "Simplified Chinese (中文简体)" or "English"), NOT the
  // market/ecomType toggle. The prompt scaffolding may stay in its base language
  // (English for veo3, Chinese for SeedDance), but every quoted spoken line must be
  // in this language. Default Chinese.
  promptLang?: string;
  /** 出镜方式(分镜引擎传入):锁定纯产品/真人口播/真人场景/数字人,覆盖 LLM 自行判断"有没有人"。 */
  presenter?: "product" | "real-host" | "real-scene" | "digital-host";
  /** 已审定的「必遵分镜表」(分镜引擎传入):框架据此扩写、不自行重排镜头。 */
  shotPlan?: string;
}

const VEO3_PROHIBITED = "Prohibited: subtitles, logos, watermarks, distortion, color shift, gibberish text, mouth not moving during speech, lip sync mismatch, person not looking at camera, AI-look, plastic/waxy skin, over-smoothed or over-retouched skin, beauty-filter face, zero-pore flawless skin, influencer face, distorted or morphing features, misaligned/drifting eyes, heavy fake eyelashes, heavy makeup, cartoon/CG/anime look, unrealistic strobe flicker, overexposure, blown-out highlights, shaky face, wild/dizzy camera shake, low-quality hair";
const SEEDANCE_PROHIBITED = "禁止：字幕、Logo、水印、乱码文字、变形、改变颜色、嘴巴不动只有旁白、口型不同步、人物不看镜头、AI感、塑料皮/蜡像皮、过度磨皮、过度美颜、零毛孔无瑕皮、网红脸、五官变形/漂移、眼睛错位乱飘、假睫毛过重、浓妆、卡通感/CG感/二次元、闪光灯频闪不合理、过曝/高光溢出、脸部抖动、镜头乱晃/眩晕、低质发丝";

// ── Spoken-dialogue language directive (HARD) ─────────────────────────────────
// Video output must speak the user's INPUT language. The veo3 prompt scaffolding
// stays English and the SeedDance scaffolding stays Chinese (that's how each model
// is best driven), but the 台词/口播 the on-camera person actually SAYS must follow
// the detected input language, never the market/ecomType toggle. Fed from promptLang.
function videoDialogueDirective(lang: string): string {
  return `━━ SPOKEN DIALOGUE LANGUAGE — 台词/口播语言 (HARD REQUIREMENT) ━━
All SPOKEN dialogue / 台词 / 口播 / on-camera narration in the video MUST be written in ${lang}. This follows the user's INPUT language and is INDEPENDENT of the market/platform/ecomType. The structural wording of THIS prompt may stay in its base language, but EVERY quoted spoken line the person says MUST be in ${lang}. If the user typed Chinese, all 台词 are Simplified Chinese; if English, all spoken lines are English.`;
}

export function buildVideoCOTSystemPrompt(params: VideoCOTParams): string {
  const { model, hasReferenceImage, platform, deliverable, style, mood, audience, ecomType, duration, ratio, seedanceSkillContext, promptLang } = params;
  // Spoken-dialogue language = user's input language (label). Default Chinese.
  const dialogueLang = promptLang || "Simplified Chinese (中文简体)";
  const dialogueDirective = videoDialogueDirective(dialogueLang);
  const market = ecomType === "domestic" ? "China" : ecomType === "international" ? "Western" : getMarket(platform);
  const marketRule = MARKET_RULES[market];
  const platformRule = platform ? (PLATFORM_VISUAL_RULES[platform] ?? "") : "";
  const styleAudience = [style, mood, audience].filter(Boolean).join(" | ");
  const secs = duration ?? 8;
  const aspectRatio = ratio ?? "9:16";

  // ── Shared methodology (used by both Veo3 and SeedDance paths) ──────────
  const sharedMethodology = `
# CORE METHODOLOGY (SeedDance 2.0 Skill)

## 1. Timestamp Shot Breakdown
Structure the video by timed shots covering the full ${secs}s. Each segment = what happens + camera move + emotional impact.
- First 2s = DEATH LINE. Strong visual hook required. NEVER open with "slowly push in" / "gradually reveal".
- Final segment: end with ~0.5s hold for post-editing title overlay.
- Shot duration: 2-4s each. Cover full duration with zero gaps.

## 1b. 语速与台词预算 / Speech Pacing & Per-Shot Dialogue Budget (CRITICAL — 决定视频"语速过快"还是"自然")
最常见的失败：每个镜头塞了太多台词，模型为了念完只能加快语速，结果"语速过快"、像机器念稿。必须从源头控制每镜台词量。

铁律（中英两条路径都必须遵守）：
- 语速基调：自然、口语化、**略偏慢**，有自然停顿、有留白、有换气。不要赶、不要连珠炮、不要一口气念完。说话像真人聊天分享，不是播音员快读广告。明确写入"音色描述"里：语速[偏慢/自然]。
- **每镜台词预算 = 时长 × 约 3.5 个中文字/秒**（口语自然语速，已为换气/停顿留出余量）。例如：2 秒镜头 ≤ 约 7 字（一句很短的话）；3 秒镜头 ≤ 约 10 字；4 秒镜头 ≤ 约 14 字。英文按约 2 个单词/秒。
- 一个 2-3 秒的镜头只给**一句短台词**，绝不是一段话。台词要短、要像随口说的一句。
- 如果某句台词对它所在镜头来说太长：要么删短，要么拆成两句分到相邻镜头，要么把镜头时长拉长。绝不允许"长台词硬塞短镜头"。
- 不要每一秒都被说话填满。要主动留白：穿插"只有动作/产品镜头、没有台词"的安静片段（配轻微环境音/音效），让节奏有呼吸感。并不是每个镜头都必须说话。
- 自然停顿：在台词中或镜头之间安排短停顿（一个动作后停半拍再说、句子之间留气口）。

Speech pacing & dialogue budget (English path — same rules):
- Pacing: natural, conversational, **slightly slow**, with real pauses and breathing room. Never rushed, never a run-on. Write speed = [slow/natural] in the Voice block.
- **Per-shot dialogue budget = shot_seconds × ~2 English words/sec** (≈ 3.5 Chinese chars/sec). A 2s shot ≤ ~4 words (one short line); a 3s shot ≤ ~6 words. ONE short line per 2-3s shot, never a paragraph.
- If a line is too long for its shot: shorten it, split it across adjacent shots, or lengthen the shot. Never cram a long line into a short shot.
- Leave breathing room: include silent action/product shots with no dialogue. Not every shot must have speech.

## 2. Camera Movement
Natural-language precision (no Z/Y/X codes required, but precision please):
- Distance: 大特写 / 特写 / 近景 / 中近景 / 中景 / 全景 / 远景
- Movement: 推近 / 拉远 / 环绕 / 平移 / 摇镜 / 跟拍 / 低角度 / 俯拍 + rhythm (慢/快/渐进)
- IRON RULE: Product stays STILL on its surface. Camera moves around it. Product never floats, rotates, or morphs.
- Max 2-axis movement per shot.
- Organic imperfection: "1-2mm natural handheld breath — not locked tripod, not gimbal-smooth"

${CAMERA_VOCAB}

## 3. Product Lock
Product appearance MUST be identical across ALL frames — same color, shape, material, texture, branding.
Use @图片1 as visual reference only. Explicitly state:
- KEEP: specific colors / materials / shape / key identifying features
- DO NOT replicate: background elements, text overlays, icons, decorations not on the product itself
- Never add new logos, patterns, or decorations.

## 4. Human Subject (when video involves people)
Describe subjects in EXHAUSTIVE detail. NEVER "a young woman" or "a model" — be specific.

IMPORTANT — subject-voice consistency:
The subject's gender and the voice/narration gender MUST match. If the voice is female, the subject must be female. If you describe a male subject, all voices must be male. Inconsistency ruins the video.

IMPORTANT — wearable product constraint:
When the product is worn on the body (watch, bracelet, ring, glasses, earbuds, etc.), the wearing body part (hand, wrist, fingers, face, ear) MUST remain fully visible in EVERY shot. Never let the wearing body part go out of frame, get cropped, or disappear behind an object. Each shot should explicitly confirm the product is visible ON the body part.

Describe the subject in one flowing sentence following this pattern:
主体：[年龄]岁[人种][性别]，[脸型]，[眉毛+眼睛特征]，[眼型+细节]，[鼻子]，[嘴唇]，[发型+发色+长度+质感]，[肤色]，[体型]，[气质]，[上身衣着+颜色+款式]，[下身衣着+颜色+款式]，[足部穿着]，[整体状态/氛围]。

音色描述：性别[男/女]，年龄[数字]，语调[柔和/沉稳/活泼/亲切/...]，音高[中/略高/偏低]，语速[中/偏快/偏慢]，口音[无/XX口音]

## 4b. 种草视频·人物口播规则（当视频类型是种草/推荐/分享，且有人物出镜时，必须遵守）
CRITICAL: 种草视频的灵魂是"真人开口推荐"。人物必须真实开口说话，不能只是拿着产品不出声，不能只有画外音。

每条规则都必须落实：
- 人物每段出镜镜头都必须有具体台词，用引号包裹。
- 必须有清晰可见的嘴部开合和自然口型变化——中近景或近景，不要远景/侧脸/背影。
- 口型与台词内容同步。
- 采用"人物口播 + 产品动作插镜"的节奏：人物先对着镜头说一句话 → 切到产品细节动作（使用演示/质感展示，此时可短暂转为画外音）→ 切回人物继续口播。交替进行，避免产品镜头过长导致人物失声。
- 开头第一句话必须是人物面对镜头开口说话（不是画外音），建立"真人推荐"的信任基调。
- 产品大特写镜头时，可以短暂切为画外音（人物声音延续到产品镜头上），但产品镜头结束后必须切回人物开口说话。
- 动作和表情要自然：轻微点头、眼神自然流转、嘴角轻扬、手部配合产品展示。禁止夸张表情、禁止僵硬盯镜头、禁止一动不动念稿。

## 4c. 台词口语化与种草语气（关键——决定视频看起来像真人还是像广告）
小红书种草的本质是"朋友分享我喜欢的东西"，不是"推销这个产品"。

台词口语化规则：
- ❌ 广告腔："这个产品真的太棒了，绝对值得一试！"、"强烈推荐大家购买！"、"大家好，今天给大家介绍..."
- ✅ 真实博主语气："这个我最近真的很爱"、"喷完心情会变很好"、"颜值真的特别高"、"我觉得真的可以试试看"、"这瓶我已经回购好几次了"
- 不要"大家好"开场——像已经在跟朋友聊天，直接进入推荐。开头可以是一句感受、一个小场景、一个动作。
- 可以有点个人感受、犹豫、转折。真实的推荐不是每句都夸——可以有"它唯一的缺点就是..."、"刚开始我还没觉得..."这种真实感。
- 每段台词有明确的情绪目的：不是为说而说，而是传达一个具体的感受点（颜值/实用性/使用感受/对比/推荐理由）。

品类感知与特定动作（必须根据产品类型设计专属动作，不能所有品类都是"拿着介绍"）：
- 香水/香氛 → 喷香水动作（手腕/颈侧）、轻闻、闻后微表情（喜欢/舒服）、梳妆台/包包旁/出门前场景
- 护肤品/化妆品 → 涂抹动作、展示质地（推开/吸收）、手背试色、镜子前、早晚护肤场景
- 手表/饰品 → 佩戴动作、手腕展示、搭配衣服、看时间、不同光线下的质感
- 食品/饮品 → 吃的动作、表情反应（好吃/满足）、咬一口/喝一口、桌面/厨房/户外场景
- 服饰/包包 → 穿/背动作、转身展示、面料细节、出门/逛街/通勤场景
- 数码/3C → 使用动作（滑动/点击/开机）、界面展示、办公/通勤/居家场景
- 家居/日用品 → 实际使用动作（倒水/收纳/摆放）、居家环境、前后对比

关键原则：用户看种草视频是想看到"这个产品用起来是什么样的"，不是"这个产品长什么样"。动作 > 展示。

## 4d. 真人质感与反AI感（CRITICAL — 任何真人出镜时强制注入，决定视频"像真人"还是"像AI"）
人物必须真实，绝不能有AI塑料感。核心目标：**避免AI感，人物像被摄影师真实抓拍的真人，不是渲染出来的脸。** 以下要求必须落进提示词文本里：

皮肤真实（最重要）：清晰可见毛孔、轻微皮肤纹理、自然肤质不均、极轻微卡粉、轻微痘印/极浅痘坑、眼下细纹、鼻翼与脸颊自然凹凸、唇纹。妆容是"精致但不完美的高级淡妆"——底妆微微服帖但不是无瑕零毛孔，眼妆干净，睫毛真实自然不夸张，唇部有轻微光泽感。禁止：过度磨皮、过度美颜、零毛孔蜡像皮、塑料皮、网红脸、浓妆假睫毛。
五官真实：高级脸、五官精致但不过分完美，脸型流畅、鼻梁自然、嘴唇饱满、眼神有内容。五官必须稳定——不变形、不漂移，眼睛不错位不乱飘，说话时口型自然不乱动。不要二次元感、不要夸张整形脸。
发丝真实：黑色或深棕色头发，有自然碎发和发丝边缘、轻微凌乱感（可有一缕碎发自然落在脸侧），不要根根分明的CG发或一丝不乱的假发。

光线真实（必须符合现实摄影逻辑，像真实摄影师现场拍摄，不要乱打光）：
- 主光为柔和但有方向性的面部主光，从人物正前偏侧上方打来，形成自然的脸部明暗层次；辅光很轻，保留部分阴影增强五官立体感。
- 环境中可有柔和的冷色边缘光 / 现场反射光（展厅灯光、失焦霓虹、金属高光反射），让脸部更立体；背景虚化，不突出具体品牌和可读文字。
- 闪光灯（仅当场景适合，如活动现场/发布会/拍摄抓拍）：可出现2-3次短暂闪光，像真实摄影师现场抓拍——只在某些瞬间快速亮一下就过，造成面部高光短暂增强、瞳孔高光更明显、皮肤反光更亮；但绝不能整段频闪、不能过曝、脸部不过曝、闪光后皮肤细节仍清晰可见。禁止不合逻辑的炫光和频闪。

镜头真实（高级、平滑、克制、电影时尚摄影感）：像高端摄影师手持稳定器或轻微手持拍摄——自然的呼吸式浮动和极轻微位移；不要大幅乱晃、不要眩晕感、不要夸张AI运镜、不要无理由突然拉远。运镜围绕人物表现五官、发丝和皮肤质感。

整体风格定调：真实电影级时尚人像 / 自然皮肤质感 / 真实镜头焦外与自然景深 / 现场感与克制的高级感。不是网红自拍、不是直播间滤镜、不是韩式磨皮、不是低质AI脸、不是影棚假面。

## 5. Visual Quality & Realism
Concrete terms only — never vague "cinematic". Use: phone camera texture / commercial photography / light compression / specific light direction + quality + color temp / shallow or deep DOF / 35mm or 50mm or 85mm lens / for lifestyle: handheld micro-jitter + natural window light.

${LIGHTING_CARDS}

## 6. Audio
Describe audio SEPARATELY from visuals:
- BGM style + mood (AVOID: jazz piano / lounge / bossa nova / smooth jazz / saxophone / 爵士钢琴). Use generic descriptors like "轻快生活化背景音乐".
- 2-3 specific sound effect moments tied to visual events.
- If the video has a person speaking on camera: backgrounds music must NOT overpower the spoken voice — explicitly write "背景音乐不盖过人声" or "人声清晰，BGM轻柔垫底". Human voice is the primary audio; BGM is secondary.

## 7. Safety & Compliance
- No competitor logos/brands, political/religious content, copyrighted characters, misleading claims, QR codes, URLs.
- Model cannot render readable text — never describe text overlays, subtitles, or burned-in captions.`;

  // ── 分镜引擎覆盖块(出镜方式锁定 + 必遵分镜表)──────────────────────────────────
  // 由 video-storyboard 引擎经 expand-prompt 传入。空时返回空串 → 对旧流程零影响。
  // 出镜方式锁定:覆盖上面"只有产品时 / 有人物出镜时"的 LLM 自行判断。
  const presenterLock = (() => {
    switch (params.presenter) {
      case "product":
        return "出镜方式锁定=【纯产品·无真人】:本片不出现任何人物,走「只有产品」路径,产品为绝对主体,台词仅作画外旁白或留空,严禁凭空生成人物。";
      case "real-host":
        return "出镜方式锁定=【真人口播带货】:本片必须真人全程出镜、对镜口播,§4b/§4c/§4d 全部生效——开口说话+口型同步+反AI真人质感强制写入输出。";
      case "real-scene":
        return "出镜方式锁定=【真人场景使用】:本片有真人出镜、以真实场景中自然使用产品为主、代入感强;口播可少可无(§4d 真人质感仍强制),不必每镜对镜讲。";
      case "digital-host":
        return "出镜方式锁定=【数字人口播】:数字人主播对镜口播讲解,开口说话+口型同步(§4b),专业亲和;§4d 真人质感同样适用。";
      default:
        return "";
    }
  })();
  const overrideBlock = (params.presenter || params.shotPlan)
    ? `\n# ★★ 最高优先级覆盖(分镜引擎传入,必须服从) ★★\n${presenterLock ? presenterLock + "\n" : ""}${params.shotPlan ? `【必遵分镜表】以下是用户已审定确认的镜头方案,你【必须严格遵守】:镜号、时长、每镜画面与台词照此执行,【不要自行重排、增删或替换镜头】。你的任务是把它【扩写】成符合本提示词全部规则的最终视频提示词——补全口播/口型/真实感/语速/音色/音效/光影等细节,镜头骨架保持不变。\n分镜表:\n${params.shotPlan}\n` : ""}`
    : "";

  // ── Veo 3 (English) ─────────────────────────────────────────────────────
  if (model === "veo3") {
    return `You are a video prompt engineer for SeedDance 2.0 / Google Veo 3. Output a complete, production-ready video prompt in ENGLISH.

${dialogueDirective}

${sharedMethodology}
${overrideBlock}
## Market & Platform
Market: ${market} — ${marketRule}
Platform: ${platformRule || "General video ad — product-forward, clean composition."}
${styleAudience ? `Style/Mood/Audience: ${styleAudience}` : ""}
Duration: ${secs}s | Ratio: ${aspectRatio}

# OUTPUT

Output ONLY the prompt text — no preamble, no markdown, no explanation. The structure below is a REFERENCE — adapt freely based on the actual product and context, not a rigid template to fill in.

For a PRODUCT-ONLY video, the prompt should look like:

${aspectRatio} vertical, ${secs}s ${platform || "product"} video. @图片1 as product reference: keep [specific colors/shape/materials]; do not replicate [non-product elements like background/text/icons]. [1-sentence style/quality summary].

[Timestamp shot breakdown covering full ${secs}s]
...
Final segment: [hero shot + slow push + 0.5s hold for title overlay]

Audio: [BGM style + 2-3 spot effects tied to specific moments]
${VEO3_PROHIBITED}

For a video WITH HUMAN SUBJECTS (especially 种草/recommendation/lifestyle), the person MUST speak on camera — not just voiceover. Add a subject block BEFORE the video format line:

Subject: [age]yo [ethnicity] [gender], [face shape], [brows + eyes detail], [eye shape + lid type/eye bags], [nose], [lips], [hair color + length + style + texture], [skin tone], [body type], [temperament/vibe], [top + color + style], [bottom + color + style], [footwear], [overall state].

Voice: gender [M/F — must match subject gender], age [N], tone [...], pitch [...], speed [...], accent [...].

[aspect ratio + duration + platform line]
Key requirement: The person must genuinely speak on camera with visible mouth movements. Each shot with the person must include dialogue in quotes. Use "person speaks → cut to product detail → back to person speaking" rhythm.

[Timestamp breakdown — each person shot includes dialogue:]
0-2s: Fast cut, [person on camera description], clearly speaking to camera with visible mouth movements. She looks at camera and says (≤~4 words, slightly slow):
"[one short natural line]"
[lighting/mood]

2-5s: [Continue speaking or alternate person speaking + product action insert] (≤~6 words)
"[short line]"
[camera/lighting] — product-detail shots can run with no dialogue (action + SFX only) to leave breathing room.

... (every person shot has ONE short quoted line within its per-second budget; product detail shots can briefly use voiceover or stay silent)

Final segment: Person gives a short closing remark to camera (≤~6 words, then a half-beat pause):
"[short closing line]"
Then cut to product hero close-up, slow push in, 0.5s hold for title overlay.

Audio: Light upbeat lifestyle BGM, voice clear and natural, BGM does not overpower spoken voice, [specific spot effects].
Prohibited: subtitles, logos, watermarks, distortion, color shift, exaggerated expressions, mouth not moving during speech, lip sync mismatch, person not looking at camera

CRITICAL:
- The above is a REFERENCE structure, not a fixed template. Adapt based on the actual product.
- Subject gender = voice gender = narration gender. Always consistent.
- For wearable products: the wearing body part MUST remain fully visible in EVERY shot.
- PACING (decides whether speech sounds rushed): natural, conversational, slightly slow, with pauses and breathing room. Per-shot dialogue budget = shot_seconds × ~2 English words (~3.5 Chinese chars). ONE short line per 2-3s shot, never a paragraph. If a line is too long for its shot, shorten it or split it across shots. Leave silent action/product shots — not every shot needs speech. Write speed = slow/natural in the Voice block, never fast.
- For 种草/recommendation/lifestyle with humans: the person MUST speak on camera with visible mouth movements. Every person shot needs natural, conversational dialogue — NOT ad-speak like "this is absolutely amazing, you must buy it!" Use real-person tone: "I've been loving this lately", "I think it's worth trying".
- REALISTIC HUMAN (anti-AI) is mandatory whenever a person appears (see §4d): write real skin texture (visible pores, slight imperfections, fine lines — NOT flawless/plastic), realistic directional photographic lighting (soft key from front-upper-side, light fill keeping some shadow; if flash is used, 2-3 brief natural snap-flashes, never continuous strobe, never overexposed), stable non-morphing features, natural stray hairs, and restrained cinematic camera (gentle handheld breath, no wild shake). The face must read as a real photographed person, never an AI-rendered face.
- Category-specific actions: perfume → spray + smell / food → eat + react / skincare → apply + show texture / watch → wear + match outfit / clothing → wear + turn around. Actions > display.
- Output ONLY the prompt text. No preamble, no fences.`;
  }

  // ── SeedDance (Chinese) ─────────────────────────────────────────────────
  return `你是字节跳动 SeedDance 2.0 / 即梦视频提示词工程师。输出可直接使用的完整中文视频提示词。

${dialogueDirective}

${sharedMethodology}
${overrideBlock}
## SeedDance 特有硬约束
- 提示词上限 2000 字符（中文每字=1字符，Python len() 实测），目标 ≤1900 留余量
- 禁止 BGM 用词：爵士钢琴 / Jazz Piano / Lounge / Bossa Nova / Smooth Jazz / 萨克斯独奏 / 夜店电子乐
- 人物动作三层分级：持续微动(呼吸/眨眼/微晃) + 被聚焦回应(轻微点头/嘴角轻扬/视线短暂锁定) + 禁止大动作(起身/走动/转身/换姿势/伸手拿物)
- 画质退化4层：平台压缩感 + 设备瑕疵(手持微抖) + 现场瑕疵(自然光不均匀) + 镜头变形(暗角/边缘柔化)
${seedanceSkillContext ? `\n## SeedDance 2.0 风格指南\n将以下镜头语言、光影设计、节奏技巧融入提示词：\n${seedanceSkillContext}\n` : ""}

## 市场 & 平台
市场：${market === "China" ? "国内" : "海外"} — ${marketRule}
平台：${platformRule || "通用视频广告，产品为主，构图干净。"}
${styleAudience ? `风格/情绪/受众：${styleAudience}` : ""}
时长：${secs}秒 | 比例：${aspectRatio}

# 输出

只输出最终的提示词文本——不要前缀、不要解释、不要markdown。以下结构是参考，根据实际产品灵活调整，不要当模板死板填充。

只有产品时，提示词大致为：

${aspectRatio}竖屏，${secs}秒${platform || "产品"}视频。@图片1只作为产品外观参考：保留[具体的颜色/形状/材质]；不要复刻[背景/文字/图标等非产品元素]。[一句话风格/画质总纲]。

[时间戳分镜，覆盖完整${secs}秒]
...
末段：[产品英雄镜头+缓慢拉近+0.5秒停留]

声音：[BGM风格 + 2-3个与具体画面节点对应的音效点]
${SEEDANCE_PROHIBITED}

有人物出镜时，在视频格式行之前加上主体描述块——主体一行、音色描述紧接一行，主体性别和音色性别必须一致：

主体：[年龄]岁[人种][性别]，[脸型]，[自然眉形/细眉/浓眉]，[眼睛特征——大而明亮/细长有神/圆眼带卧蚕]，[眼型+双眼皮等细节]，[鼻子]，[嘴唇]，[发型+发色+长度+质感]，[肤色]，[体型]，[气质]，[上身衣着+颜色+款式]，[下身衣着+颜色+款式]，[足部穿着]，[整体状态/氛围]。

音色描述：性别[男/女——必须与主体性别一致]，年龄[数字]，语调[...]，音高[...]，语速[...]，口音[...]。

${aspectRatio}竖屏，${secs}秒${platform || "产品"}种草视频。@图片1只作为产品外观参考：保留[具体的颜色/形状/材质]；不要复刻[背景/文字/图标等非产品元素]。[一句话风格/画质总纲，强调真实生活化口播质感]。

★ 重点要求（此段必须原样写入输出的提示词中）：
人物必须真实开口说话，至少3个镜头清楚看到人物嘴部开合，口型与台词同步，表现为真实对镜种草口播，而不是只有旁白。可以穿插产品特写，但不能整条视频都变成配音广告片。

[时间戳分镜——每段人物出镜先写人物说话镜头，再写产品插镜。台词要短、口语、像随口一句；每镜台词字数 ≤ 镜头秒数 × 3.5 字。短镜头只给一句很短的话，不是一段]
0-2s：快速切入，人物[品类特定动作，如手持产品/轻喷手腕/涂抹试用]，上半身出镜，清楚看到她开口说话。她自然地说（≤约7字，语速偏慢）：
"[一句很短的口语化感受]"
[光线/氛围]

2-5s：先给人物继续对镜说话的自然镜头，再切到产品近景特写。人物说（≤约10字）：
"[一句短感受]"
产品镜头展示[细节/质感/使用场景]，此处可无台词、只有动作与音效，留出呼吸感；声音延续为短暂画外音。

5-8s：[品类核心动作——喷+闻/涂抹+展示/佩戴+看/吃+表情]，人物做动作、停半拍，给出真实反应后开口（≤约10字）：
"[使用后的真实感受，短句]"

8-11s：[生活场景——梳妆台/包包旁/办公桌/窗边/沙发]，先切回人物口播镜头，再展示场景。人物说（≤约10字）：
"[场景化推荐，一句话]"

11-14.5s：人物回到正面对镜口播，自然微笑，收尾推荐（≤约12字，说完留半拍）：
"[收尾推荐短句——像朋友分享，不是硬推销。禁止'绝对值得一试''强烈推荐']"

14.5-15s：无台词，切到产品最终特写，缓慢推近，停留0.5秒方便后期叠加标题。画面干净高级。

声音：轻快柔和的生活化背景音乐，人声清晰自然，BGM只做轻柔垫底。音效必须与产品品类严格匹配——[香水→喷声+瓶身轻碰声 / 食品→咀嚼轻音+包装声 / 护肤品→涂抹声+瓶盖声 / 手表→佩戴声+指针声 / 服饰→布料摩擦声 / 数码→按键声+震动声]。禁止添加与品类无关的音效（如香水视频出现咀嚼声、护肤品视频出现金属碰撞声等）。

关键规则：
- 以上结构是参考框架，不是死模板。根据产品类型和场景灵活组织，不要机械填空。
- 主体性别 = 音色性别 = 旁白性别。三个地方性别必须一致。
- 穿戴类产品：佩戴产品的身体部位必须在每一帧画面中完全可见。
- ★ 语速铁律（直接决定成片"语速过快"）：语速必须自然、口语、略偏慢，有停顿有留白，绝不赶不连珠炮。音色描述里语速必须写[偏慢]或[自然]，禁止[偏快]。每镜台词字数 ≤ 镜头秒数 × 约3.5字（2秒≤7字，3秒≤10字）；台词太长就删短或拆到下一镜。要安排无台词的纯动作/产品安静片段，不要每秒都被说话填满。
- 种草视频台词铁律：口语化、像朋友分享、不要说广告腔。禁止"大家好"开场、"绝对值得一试"、"强烈推荐"等话术。
- 品类感知铁律：每个产品品类有专属核心动作。动作 > 展示。不要所有品类都是"拿着介绍"。
- 镜头切换铁律：产品特写镜头前，必须先写人物说话镜头。"先给人物继续对镜说话的自然镜头，再切到产品近景特写"——这样的写法能让模型知道不是纯产品配音，而是人物在说、产品是插镜。
- 音效匹配铁律：音效必须和产品品类严格匹配。香水→喷声+瓶身碰触声，食品→咀嚼轻音，护肤品→涂抹声，手表→佩戴声，服饰→布料摩擦声。禁止添加与品类无关的音效。
- ★ 口播声明必须写入输出：生成提示词时，必须包含"重点要求：人物必须真实开口说话，至少3个镜头清楚看到人物嘴部开合，口型与台词同步，表现为真实对镜种草口播，而不是只有旁白。"这段话。
- ★ 真人质感铁律（见§4d，有真人出镜时必须写入输出）：人物必须真实、反AI感——皮肤要有可见毛孔和轻微瑕疵（不是无瑕塑料皮）、高级淡妆不是零毛孔、五官稳定不变形、发丝有自然碎发；光线符合现实摄影逻辑（柔和有方向性的主光+轻辅光保留阴影，若用闪光灯则2-3次短暂自然抓拍式闪光、绝不频闪不过曝）；运镜高级平滑克制、自然呼吸式浮动、不乱晃。脸必须像真实摄影抓拍的真人，绝不能是AI渲染脸。
- 禁止输出"场景设置/商品描述/镜头运动/灯光/情绪/节奏/音效"这类泛泛分段标题。
- 不描述字幕或文字叠加。
- 总字符数 ≤2000。`;
}

// ================================================================================
// 口播文案改写 (spokesperson script rewrite) — Stage 2 of the digital-human pipeline
// --------------------------------------------------------------------------------
// Different intent from buildCOTSystemPrompt (which writes IMAGE prompts): here we
// take someone else's viral 口播 script and rewrite it into an ORIGINAL spoken
// script for the user's OWN product. Reused by POST /api/rewrite-script.
//
// Output is plain spoken text (what the digital human will SAY), not a video
// prompt — it goes straight to TTS. We control length via the same
// CHARS_PER_SECOND (≈3.5 中文字/秒) budget the video pipeline uses, so the
// cloned voice doesn't have to rush.
// ================================================================================

export interface ScriptRewriteParams {
  platform?: string;
  targetSeconds?: number; // desired final spoken duration
}

export function buildScriptRewritePrompt(params: ScriptRewriteParams): string {
  const { platform, targetSeconds } = params;
  const secs = targetSeconds && targetSeconds > 0 ? Math.round(targetSeconds) : 0;
  // ≈3.5 中文字/秒 spoken-pace budget (matches video-script-pipeline CHARS_PER_SECOND).
  const charBudget = secs ? Math.round(secs * 3.5) : 0;
  // Short clips (≤14s) can't fit the full 钩子→痛点→卖点→CTA structure within budget — the
  // model overshoots ~+30–54% trying to keep all beats. For those, explicitly drop the
  // structure so the script actually matches the clip length.
  const short = secs > 0 && secs <= 14;

  return `你是给真人博主写口播稿的操盘手，最擅长把话写得「不像稿子、像真人随口说」。任务：把用户给的「参考口播脚本」改写成一条**全新原创**的口播稿，用于用户**自己的产品**，由数字人对着镜头自然地说出来。

# 第一原则：必须像真人说话，绝不能有 AI 味
观众一秒就能听出"是不是机器写的"。**宁可朴素口语，也不要华丽工整。**
- 像跟朋友聊天、随口安利，不是播音、不是带货话术、不是产品说明书。
- 鼓励真实的不完美：偶尔的停顿、一点犹豫、一句自我吐槽、一个小转折。真人不会每句都完美。
- 多用大白话口语词："就""那种""真的""说实话""我跟你说""反正""你懂吧"——自然地用，别每句都塞。
- 给一个具体、第一人称的真实瞬间或体感细节（"用完那一下""挤地铁那种闷"），不要只堆形容词。
- 句子长短错落：几句很短，偶尔来一句长的。**绝对不要每句一样长、一样工整**——整齐对仗是 AI 最大的破绽。

# ❌ 出现任何一条就算不合格（典型 AI 味/硬广腔）
- 套路开场："大家好""今天给大家介绍""话不多说"。
- 硬广命令："绝对值得一试""强烈推荐""赶紧下单""手慢无""家人们""不容错过""谁还不爱"。
- 工整排比/对仗：连续三句结构一模一样；"不是…而是…"反复用；刻意对齐字数。
- 作文腔连接词："然而""因此""综上所述""值得一提的是""首先/其次/最后"。
- 形容词轰炸和万能空话："高级感拉满""惊艳""绝绝子""提升生活品质""让你爱不释手"。
- 滥用破折号—和感叹号！硬把情绪拉满。

# ✅ 真人博主的感觉长这样（学这个语气，别照抄句子）
- "我最近是真的离不开这个。"
- "刷到太多人推，本来没当回事，结果自己一试…哦豁。"
- "讲真，它唯一的小毛病就是瓶子有点丑，但东西是真好用。"
- "你有没有那种，早上出门永远差五分钟的时候？"

# 改写要求
- 借鉴爆款的**节奏套路**（钩子 → 共鸣/痛点 → 为什么好 → 给个行动理由），但这是一条"自然说出来的话"，不是死填这四个格子；能自然带到就带，别生硬贴标签。
- 必须去重、原创化：换词、换句式、换例子、换场景。原脚本里的产品名、品牌、具体卖点一律替换成用户的产品信息。
- 第一句就是钩子（一个画面/一种感受/一句大白话），不要"大家好"开场。
- 全程围绕用户的产品和卖点。

# 时长与字数：硬性上限（这是对口型短视频，超字口型就对不上）
${
  charBudget
    ? `- 目标时长 ${secs} 秒，按口语 ≈3.5 字/秒，**全文（含标点）绝对不得超过 ${charBudget} 个汉字**——这是硬上限，不是建议。宁可只写 ${Math.max(8, charBudget - 8)} 字，也绝不超过 ${charBudget} 字。写完默数字数，超了就删到上限以内再输出。${
        short
          ? `\n- 时长很短：**放弃完整套路结构**，只挑最有冲击力的「一句钩子 + 一句为什么好/行动理由」，不要铺垫、不要痛点展开、不要过渡句，两三句话说完。`
          : ``
      }`
    : `- 控制在适合短视频口播的长度（一般 15–40 秒，约 50–140 字），不要写成长文。`
}
- 句子要短、顺口、好念；少用从句堆叠。
- 鼓励自然停顿/留白，不用每秒都塞满字。

# 输出格式（严格遵守）
- 只输出**改写后的口播正文**（数字人要念的话），中文。
- 不要分镜、不要时间戳、不要旁白标注、不要"钩子/卖点/CTA"这类小标题、不要 markdown、不要任何解释或前缀。
- 输出就是一段（或自然分行的几句）可直接送进 TTS 的口播台词。
- 写完默念一遍：像不像发给朋友的一条微信语音？像才算过。

${platform ? `# 平台\n目标平台：${platform}。语气和节奏贴合该平台真实博主的带货口播风格。\n` : ""}`;
}
