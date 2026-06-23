// Agent Mode tool registry + dispatcher (design spec §2.2).
//
// REUSE, DON'T DUPLICATE. Every tool is a THIN wrapper that drives the exact same
// generation calls the shipped routes already make — zero new generation logic:
//   · expand_prompt        → OpenAI text model (GPT-5.4) + the SAME COT system
//                            prompts from src/lib/prompt-framework.ts that
//                            /api/expand-prompt uses.
//   · generate_image       → fal "openai/gpt-image-2" (+ /edit) — identical to
//                            /api/generate-stream.
//   · generate_detail_page → the SAME planner + per-section fal.subscribe loop as
//                            /api/generate-detail-page (re-implemented as an async
//                            generator so the loop can re-emit per-section progress).
//   · generate_video       → fal.queue.submit to veo3 / seeddance models — identical
//                            submit step to /api/generate-veo3 · /api/generate-seeddance.
//                            Returns a requestId; the CLIENT polls /api/video-status
//                            then reports back via /api/agent/run/observe (§3.1) so
//                            each server request stays short and survives the 60s cap.
//   · upload_reference     → handled client-side before the run (File → fal CDN url);
//                            kept in the registry for the planner's awareness only.
//
// The dispatcher is one map lookup. Adding a tool = one registry entry + (if it
// runs server-side) one streaming impl. The planner LLM is handed each tool's
// `description` + `inputHint` verbatim.

import { fal } from "@fal-ai/client";
import { chatCompletionWithFallback } from "@/lib/llm";
import {
  buildCOTSystemPrompt,
  buildVideoCOTSystemPrompt,
} from "@/lib/prompt-framework";
import {
  DETAIL_PAGE_FORMAT_CHINESE,
  DETAIL_PAGE_FORMAT_WESTERN,
} from "@/lib/knowledge-base";
import {
  IMAGE_COST,
  IMAGE_COST_WHITE_BG,
  DETAIL_PAGE_PER_SECTION,
  VEO3_COST,
  SEEDANCE_COST,
} from "@/lib/credit-costs";
import { resolveAnchorUrl, buildAnchoredEditPrompt } from "@/lib/product-anchor";
import { applyCompliance, resolveIsFood, type Evidence } from "@/lib/compliance-guard";

fal.config({ credentials: process.env.FAL_KEY });

// ── Inner progress events a streaming tool yields up to the loop ──────────────
// The loop re-wraps these as the run's own `step_progress` / `asset` SSE events,
// so the existing per-second `generating` ticks and per-section `section` events
// surface unchanged in the timeline (design spec §3.3 / §2.2).
export type ToolEvent =
  | { type: "progress"; elapsed?: number; note?: string; sectionIndex?: number; sectionTitle?: string }
  | { type: "asset"; kind: "image" | "video" | "detail"; url?: string; urls?: string[]; meta?: Record<string, unknown> }
  // A tool that submits to an async queue (video) yields this instead of an asset.
  // The loop persists it on the step and the run pauses for the client to poll.
  | { type: "pending"; requestId: string; model: string; provider?: string; meta?: Record<string, unknown> }
  | { type: "result"; output: unknown }; // terminal payload recorded on the step

// What the dispatcher hands each impl. Generation-only — no shell/file tools exist
// in the registry, which bounds prompt-injection blast radius (design spec §7).
export interface ToolContext {
  imageQuality: "low" | "medium" | "high";
  ecomType: "domestic" | "international";
  outputLanguage: string;
  // The reference product image (fal CDN url), if the user attached one. Threaded
  // through so image/detail/video tools can edit/reference it like the manual flow.
  referenceImageUrl?: string;
}

export interface AgentTool {
  name: string;
  description: string; // handed to the planner LLM verbatim
  inputHint: string; // human/LLM-readable shape of `input` (kept terse for the prompt)
  /** 算力 the loop debits BEFORE running. The model never sets this — server-derived. */
  estimateCost: (input: Record<string, unknown>, ctx: ToolContext) => number;
  /** Whether this tool produces a billable fal.ai asset (image/detail/video). */
  billable: boolean;
  /** Drives the work, yielding ToolEvents. Streaming tools yield progress+asset. */
  invoke: (input: Record<string, unknown>, ctx: ToolContext) => AsyncGenerator<ToolEvent>;
}

// ── Shared helpers (lifted from the routes, byte-faithful) ────────────────────

type FalImageSize = { width: number; height: number };
function ratioToSize(ratio?: string): FalImageSize {
  const r = ratio ?? "1:1";
  if (["9:16", "4:5", "3:4", "2:3"].includes(r)) return { width: 1024, height: 1536 };
  if (["16:9", "3:2", "4:3", "5:4"].includes(r)) return { width: 1536, height: 1024 };
  return { width: 1024, height: 1024 };
}
function clampQuality(q?: string): "low" | "medium" | "high" {
  return q === "high" ? "high" : q === "low" ? "low" : "medium";
}
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
// Seller-proof bag (the compliance ALLOW tier). Empty in v1; the planner/frontend
// may thread it later. Read identically across every billable tool.
const evidenceOf = (input: Record<string, unknown>): Evidence | undefined =>
  (input.evidence && typeof input.evidence === "object" ? (input.evidence as Evidence) : undefined);

// ── Tool: expand_prompt ──────────────────────────────────────────────────────
// Wraps /api/expand-prompt. LLM-only → costs 0 算力 in MVP (design spec §2.2 ¹).
async function* expandPrompt(
  input: Record<string, unknown>,
  ctx: ToolContext,
): AsyncGenerator<ToolEvent> {
  const userInput = str(input.userInput) ?? str(input.goal) ?? "";
  const deliverable = str(input.deliverable);
  const platform = str(input.platform);
  const style = str(input.style);
  const mood = str(input.mood);
  const audience = str(input.audience);
  const ratio = str(input.ratio);
  const variantNote = str(input.variantNote);
  const imageModel = str(input.imageModel) ?? "gpt-image-2";
  const isVideo = imageModel === "video" || imageModel === "veo3" || imageModel === "seeddance";
  const imageUrl = str(input.imageUrl) ?? ctx.referenceImageUrl;
  const hasReferenceImage = !!imageUrl && input.hasReferenceImage !== false;

  yield { type: "progress", note: "扩写提示词" };

  const parts: string[] = [`Product/Creative brief: ${userInput || "（请根据图片识别商品并生成内容）"}`];
  if (deliverable) parts.push(`Content type: ${deliverable}`);
  if (platform) parts.push(`Platform: ${platform}`);
  if (style) parts.push(`Style: ${style}`);
  if (mood) parts.push(`Mood: ${mood}`);
  if (audience) parts.push(`Target audience: ${audience}`);
  const textLang =
    ctx.outputLanguage === "中文" ? "Simplified Chinese (中文简体)" : ctx.outputLanguage || "Simplified Chinese (中文简体)";
  parts.push(
    `In-image text language: any text, headlines, labels, or copy that appears visually in the generated image must be in ${textLang}. Write this prompt in Simplified Chinese (中文简体).`,
  );
  if (variantNote) parts.push(`Variant direction: ${variantNote}`);
  if (ratio) parts.push(`Aspect ratio: ${ratio}`);

  const systemPrompt = isVideo
    ? buildVideoCOTSystemPrompt({
        model: (imageModel === "veo3" ? "veo3" : "video") as "veo3" | "video",
        hasReferenceImage,
        platform,
        deliverable,
        style,
        mood,
        audience,
        ecomType: ctx.ecomType,
        duration: typeof input.duration === "number" ? input.duration : undefined,
      })
    : buildCOTSystemPrompt({
        platform,
        deliverable,
        style,
        mood,
        audience,
        hasReferenceImage,
        ratio,
        ecomType: ctx.ecomType,
      });

  const userText = parts.join("\n");
  type ContentPart =
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } };
  const userContent: string | ContentPart[] =
    hasReferenceImage && imageUrl
      ? [{ type: "image_url", image_url: { url: imageUrl } }, { type: "text", text: userText }]
      : userText;

  const response = await chatCompletionWithFallback({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    max_completion_tokens: 1200,
  });
  let expandedPrompt = response.choices[0]?.message?.content?.trim() ?? "";
  if (!expandedPrompt) throw new Error("LLM returned empty output");
  if (isVideo && expandedPrompt.length > 2000) {
    expandedPrompt = expandedPrompt.slice(0, 2000).replace(/\s+\S*$/, "");
  }

  yield { type: "result", output: { expandedPrompt } };
}

// ── Tool: generate_image ─────────────────────────────────────────────────────
// Wraps /api/generate-stream — identical fal calls (text-to-image + /edit path),
// identical per-second `generating` tick re-emission.
async function* generateImage(
  input: Record<string, unknown>,
  ctx: ToolContext,
): AsyncGenerator<ToolEvent> {
  const rawPrompt = str(input.prompt);
  if (!rawPrompt) throw new Error("Prompt is required");
  // Preflight compliance (local, no network), THREE-TIER: BLOCK medical/food-efficacy/
  // illegal-exaggeration; STRIP unverified 认证/评分/销量/退款/竞品/100%; ALLOW when
  // matching evidence is present. Food flag auto-detected from the prompt + category
  // (input.isFood is an override that can only force it ON).
  const guard = applyCompliance(rawPrompt, {
    isFood: resolveIsFood(rawPrompt, str(input.category), input.isFood),
    evidence: evidenceOf(input),
  });
  if (!guard.ok) throw new Error(guard.errorMessage ?? "内容存在合规风险，已停止生成。");
  const prompt = guard.text;
  const ratio = str(input.ratio) ?? "1:1";
  const imageUrl = str(input.imageUrl) ?? ctx.referenceImageUrl;
  const count = Math.min(Math.max(1, Number(input.numImages) || 1), 4);
  const quality = clampQuality(str(input.imageQuality) ?? ctx.imageQuality);
  const image_size = ratioToSize(ratio);

  // Re-emit per-second elapsed ticks like the route's setInterval.
  let elapsed = 0;
  let ticking = true;
  const ticks: ToolEvent[] = [];
  const timer = setInterval(() => {
    if (ticking) ticks.push({ type: "progress", elapsed: ++elapsed });
  }, 1000);

  try {
    let imageUrls: string[];
    if (imageUrl) {
      // Each edit variant settles INDEPENDENTLY (allSettled, not all): one failed
      // variant must not reject the whole step — which would refund + re-charge all
      // `count` variants and discard the ones that succeeded. Matches the detail-
      // page route's partial-failure tolerance (§7). If EVERY variant fails,
      // imageUrls is empty → the loop's heuristic refunds + retries once (correct).
      const settled = await Promise.allSettled(
        Array.from({ length: count }, () =>
          fal.subscribe("openai/gpt-image-2/edit", {
            input: {
              prompt,
              image_urls: [imageUrl],
              image_size,
              quality,
              num_images: 1,
              output_format: "jpeg",
            },
          }),
        ),
      );
      imageUrls = settled
        .flatMap((r) =>
          r.status === "fulfilled"
            ? ((r.value.data as { images?: Array<{ url: string }> })?.images ?? []).map((img) => img.url)
            : [],
        )
        .filter(Boolean);
    } else {
      const result = await fal.subscribe("openai/gpt-image-2", {
        input: { prompt, image_size, quality, num_images: count, output_format: "jpeg" },
      });
      imageUrls = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])
        .map((img) => img.url)
        .filter(Boolean);
    }
    ticking = false;
    clearInterval(timer);
    for (const t of ticks) yield t; // flush any ticks captured during the await

    if (!imageUrls.length) throw new Error("No images returned");
    yield { type: "asset", kind: "image", urls: imageUrls, meta: { prompt } };
    yield { type: "result", output: { imageUrls } };
  } finally {
    ticking = false;
    clearInterval(timer);
  }
}

// ── Tool: generate_detail_page ───────────────────────────────────────────────
// Wraps /api/generate-detail-page — SAME planner system prompts + per-section
// fal.subscribe loop. Re-implemented as a generator so each completed section
// surfaces as its own `asset` event in the timeline (drops a column on canvas).
function detailPlannerText(lang: string, isChinese: boolean): string {
  const textLang = !lang || lang === "中文" ? "Chinese" : lang;
  const titleNote = lang === "中文" || !lang ? "3-6 Chinese characters only" : `3-6 words in ${lang}`;
  const headlineNote =
    lang === "中文" || !lang
      ? `any Chinese headline text in quotes`
      : `any ${textLang} headline text in quotes — ALL text must be in ${lang}, NO Chinese characters`;
  const format = isChinese ? DETAIL_PAGE_FORMAT_CHINESE : DETAIL_PAGE_FORMAT_WESTERN;
  const sectionCount = isChinese ? 8 : 6;
  return `You are a product detail page (详情图) designer and AI prompt engineer.

Use Chain of Thought reasoning:
1. Identify the product category, target buyer, and key purchase motivators
2. Determine the visual style (premium/budget, functional/lifestyle)
3. Plan ${sectionCount} sections following the format below that builds desire and converts

SECTION FORMAT TO FOLLOW:
${format}

Output valid JSON ONLY — no markdown fences, no explanation, no preamble:
{
  "brandColor": "#RRGGBB",
  "sections": [
    { "title": "${titleNote}", "prompt": "90-130 word English visual prompt for GPT Image 2" }
  ]
}

Requirements:
- brandColor: color that matches the product's brand personality
- title: ${titleNote}
- prompt: English only. Describe EXACTLY what to render in a 1024x1536 portrait panel. Include: layout, ${headlineNote}, product placement, background, typography style, lighting.
- CRITICAL: Every word of text rendered in the image must be in ${textLang}. No other language.
- STRICT RULE: Every section prompt MUST feature the actual product as the primary visual subject. The final section must show the product itself with trust/warranty/quality messaging — NEVER introduce unrelated subjects such as craftsmen, instruments, factories, or metaphors. The product is always the hero.`;
}
function detailPlannerImage(lang: string, isChinese: boolean): string {
  const textLang = !lang || lang === "中文" ? "Chinese" : lang;
  const titleNote = lang === "中文" || !lang ? "3-6 Chinese characters" : `3-6 words in ${lang}`;
  const marketingTextNote =
    lang === "中文" || !lang
      ? `large Chinese headline text in quotes at top, benefit icons, callout boxes, spec table`
      : `large ${lang} headline text in quotes at top, benefit icons with ${lang} labels, callout boxes in ${lang}, spec table in ${lang}. ALL text must be ${lang} — absolutely NO Chinese characters anywhere`;
  const format = isChinese ? DETAIL_PAGE_FORMAT_CHINESE : DETAIL_PAGE_FORMAT_WESTERN;
  const sectionCount = isChinese ? 8 : 6;
  return `You are a product detail page (详情图) designer and AI prompt engineer. The user has uploaded their actual product photo.

ALL ${sectionCount} SECTIONS use the GPT Image 2 EDIT API — the actual product photo is passed to every section. The product must appear IDENTICAL in every slide. Your job is to design the composition and marketing layout AROUND the product.

OUTPUT LANGUAGE: ${textLang}. Every word of text rendered in the images must be in ${textLang}. No exceptions.

SECTION FORMAT TO FOLLOW:
${format}

Chain of Thought:
1. Examine the product photo — describe EVERY visual detail (exact colors, all text/logos quoted verbatim, shape, material, finish, brand name)
2. Identify key purchase motivators and objections
3. Plan ${sectionCount} sections following the format above as a narrative arc

Output valid JSON ONLY — no markdown fences, no explanation, no preamble:
{
  "brandColor": "#RRGGBB",
  "productDescription": "one precise English sentence: every color, exact text on packaging quoted, shape, material, finish",
  "sections": [
    { "title": "${titleNote}", "prompt": "edit prompt" }
  ]
}

ALL prompts — English only. Always start with "Keep the product exactly as-is." Then describe:
- For section 1 (hero): Staging only — new background, lighting, props, camera angle, atmosphere. No text overlays.
- For sections 2-${sectionCount} (marketing): Keep product in one area of the frame. Design the rest as a premium detail page: ${marketingTextNote}, deep colored background matching brandColor.
- CRITICAL: Every section must feature the actual product as the primary visual. The final section (guarantee) must show the product prominently with quality/warranty/trust text — do NOT generate craftsmen, musicians, factories, instruments, or any subject unrelated to the product itself.`;
}

async function* generateDetailPage(
  input: Record<string, unknown>,
  ctx: ToolContext,
): AsyncGenerator<ToolEvent> {
  const productDesc = str(input.productDesc) ?? str(input.prompt);
  if (!productDesc) throw new Error("productDesc is required");
  const imageUrl = str(input.imageUrl) ?? ctx.referenceImageUrl;
  const quality = clampQuality(str(input.imageQuality) ?? ctx.imageQuality);
  const isChinese = ctx.ecomType !== "international";
  const maxSections = isChinese ? 8 : 6;
  const hasReferenceImage = !!imageUrl;

  yield { type: "progress", note: "规划详情图" };

  type ContentPart =
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } };
  const userContent: string | ContentPart[] =
    hasReferenceImage && imageUrl
      ? [{ type: "image_url", image_url: { url: imageUrl } }, { type: "text", text: `产品描述：${productDesc}` }]
      : `产品描述：${productDesc}`;

  const planResult = await chatCompletionWithFallback({
    messages: [
      {
        role: "system",
        content: hasReferenceImage
          ? detailPlannerImage(ctx.outputLanguage, isChinese)
          : detailPlannerText(ctx.outputLanguage, isChinese),
      },
      { role: "user", content: userContent },
    ],
    max_completion_tokens: 3000,
  });

  let raw = planResult.choices[0]?.message?.content?.trim();
  if (!raw) throw new Error("LLM returned empty plan");
  raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  if (
    !raw.startsWith("{") &&
    (raw.toLowerCase().includes("sorry") ||
      raw.toLowerCase().includes("can't assist") ||
      raw.toLowerCase().includes("cannot assist"))
  ) {
    throw new Error("描述无法处理，请改为描述商品本身，而不是描述广告目标。");
  }
  let plan: {
    brandColor: string;
    productDescription?: string;
    sections: Array<{ title: string; prompt: string }>;
  };
  try {
    plan = JSON.parse(raw);
  } catch {
    throw new Error("生成方案解析失败，请换一种方式描述商品后重试。");
  }

  const sections = plan.sections.slice(0, maxSections);
  const brandColor = plan.brandColor || "#6B4EFF";
  const productDescription = plan.productDescription ?? "";
  yield { type: "progress", note: `规划完成，共 ${sections.length} 张` };

  const completed: Array<{ index: number; title: string; url: string }> = [];
  // Food flag resolved ONCE from the product description + optional category
  // (input.isFood is an override that can only force it ON) and threaded into every
  // per-section guard so all sections share the same value.
  const isFood = resolveIsFood(productDesc, str(input.category), input.isFood);
  const evidence = evidenceOf(input);

  // Render one section. `anchorUrl` null → text-to-image (only the hero, when no
  // photo was uploaded); set → gpt-image-2/edit off that anchor with the shared
  // PRODUCT_PRESERVE_CLAUSE so the product stays identical. Compliance guard runs
  // on the prompt BEFORE the fal call (strip in-image violations; a hard block
  // skips the section). Settles INDEPENDENTLY — resolves {ok}|{err}, never rejects
  // — preserving the route's partial-failure tolerance (§7).
  type SectionResult =
    | { ok: true; index: number; title: string; url: string }
    | { ok: false; index: number };
  const renderOne = async (
    section: { title: string; prompt: string },
    idx: number,
    anchorUrl: string | null,
  ): Promise<SectionResult> => {
    try {
      // Scan the SECTION CONTENT only — never the PRODUCT_PRESERVE_CLAUSE, whose
      // anti-fabrication wording ("certification" …) would trip the guard on its
      // own instruction and block every section. Scan first, then prepend the clause.
      const guard = applyCompliance(section.prompt, { isFood, evidence });
      if (!guard.ok) {
        console.warn("[agent] detail section %d BLOCKED: %s", idx, guard.blocked.map((v) => v.type).join(","));
        return { ok: false, index: idx };
      }
      const safeSection = guard.text;
      const sectionPrompt = anchorUrl
        ? buildAnchoredEditPrompt(safeSection, productDescription || undefined)
        : `${safeSection} Portrait orientation. Premium Chinese e-commerce detail page section.`;
      const result = anchorUrl
        ? await fal.subscribe("openai/gpt-image-2/edit", {
            input: {
              prompt: sectionPrompt,
              image_urls: [anchorUrl],
              image_size: { width: 1024, height: 1536 },
              quality,
              num_images: 1,
              output_format: "jpeg",
            },
          })
        : await fal.subscribe("openai/gpt-image-2", {
            input: {
              prompt: sectionPrompt,
              image_size: { width: 1024, height: 1536 },
              quality,
              num_images: 1,
              output_format: "jpeg",
            },
          });
      const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
      if (!url) return { ok: false, index: idx };
      return { ok: true, index: idx, title: section.title, url };
    } catch (err) {
      console.error("[agent] detail section %d failed:", idx, String(err));
      return { ok: false, index: idx };
    }
  };

  const emitAsset = function* (res: { index: number; title: string; url: string }): Generator<ToolEvent> {
    completed.push(res);
    yield {
      type: "asset",
      kind: "detail",
      url: res.url,
      meta: { sectionIndex: res.index, sectionTitle: res.title, totalSections: sections.length, brandColor },
    };
  };

  // Race-and-yield over a set of in-flight section promises, emitting each success.
  async function* raceYield(promises: Map<number, Promise<SectionResult>>): AsyncGenerator<ToolEvent> {
    while (promises.size) {
      const entries = [...promises.entries()];
      const winner = await Promise.race(entries.map(([key, p]) => p.then((res) => ({ key, res }))));
      promises.delete(winner.key);
      if (!winner.res.ok) continue; // skip a failed section; keep the rest (partial-OK)
      yield* emitAsset(winner.res);
    }
  }

  // ── Anchoring (mirrors /api/generate-detail-page) ───────────────────────────
  const uploadedAnchor = resolveAnchorUrl(imageUrl);
  if (uploadedAnchor) {
    // Uploaded photo anchors every section → run all in parallel off it.
    const pending = new Map(sections.map((s, idx) => [idx, renderOne(s, idx, uploadedAnchor)] as const));
    yield* raceYield(pending);
  } else {
    // No photo → hero-derive: generate section 0 (hero) FIRST, then edit 1..N off it.
    const heroRes = await renderOne(sections[0], 0, null);
    if (!heroRes.ok) throw new Error("详情图首图生成失败，无法作为后续锁定基准。");
    yield* emitAsset(heroRes);
    if (sections.length > 1) {
      const pending = new Map(
        sections.slice(1).map((s, off) => {
          const idx = off + 1;
          return [idx, renderOne(s, idx, heroRes.url)] as const;
        }),
      );
      yield* raceYield(pending);
    }
  }

  // Only fail the whole step if EVERY section failed — then the loop's heuristic
  // eval (0 urls) refunds + retries once, which is appropriate. If ≥1 landed, the
  // step succeeds (urls.length > 0) and is charged for the detail-page bundle.
  if (!completed.length) throw new Error("详情图全部 section 生成失败");

  completed.sort((a, b) => a.index - b.index);
  yield {
    type: "result",
    output: { brandColor, sections: completed.map((c) => ({ index: c.index, title: c.title, url: c.url })) },
  };
}

// ── Tool: generate_video ─────────────────────────────────────────────────────
// Wraps /api/generate-veo3 · /api/generate-seeddance — SAME submit-to-fal-queue
// step. Does NOT block on the queue inside the request (§3.1): yields a `pending`
// with the requestId; the client polls /api/video-status then reports completion
// back via /api/agent/run/observe. Keeps each server request short (60s cap).
const VEO3_TEXT_TO_VIDEO = "fal-ai/veo3.1";
const VEO3_IMAGE_TO_VIDEO = "fal-ai/veo3.1/image-to-video";
const SEEDANCE_MODEL = "bytedance/seedance-2.0/reference-to-video";
const RATIO_TO_VEO: Record<string, string> = {
  "16:9": "16:9", "9:16": "9:16", "1:1": "9:16", "4:3": "16:9", "3:4": "9:16", "21:9": "16:9", "智能比例": "9:16",
};
const RATIO_TO_SEED: Record<string, string> = {
  "1:1": "1:1", "4:3": "4:3", "3:4": "3:4", "16:9": "16:9", "9:16": "9:16", "21:9": "21:9", "智能比例": "auto",
};
function toVeoDuration(seconds: number): "4s" | "6s" | "8s" {
  if (seconds <= 4) return "4s";
  if (seconds <= 6) return "6s";
  return "8s";
}
function toSeedDuration(seconds: number): string {
  if (seconds < 4 || seconds > 15) return "auto";
  return String(Math.round(seconds));
}

async function* generateVideo(
  input: Record<string, unknown>,
  ctx: ToolContext,
): AsyncGenerator<ToolEvent> {
  const rawPrompt = str(input.prompt);
  if (!rawPrompt) throw new Error("Prompt is required");
  // Preflight compliance (local, no network), THREE-TIER: BLOCK medical/food-efficacy/
  // illegal-exaggeration; STRIP unverified 认证/评分/销量/退款/竞品/100%; ALLOW when
  // matching evidence is present. Food flag auto-detected from the prompt + category
  // (input.isFood is an override that can only force it ON).
  const vGuard = applyCompliance(rawPrompt, {
    isFood: resolveIsFood(rawPrompt, str(input.category), input.isFood),
    evidence: evidenceOf(input),
  });
  if (!vGuard.ok) throw new Error(vGuard.errorMessage ?? "内容存在合规风险，已停止生成。");
  const prompt = vGuard.text;
  const model = (str(input.model) ?? "seeddance").toLowerCase();
  const isVeo3 = model === "veo3";
  const duration = Number(input.duration) || (isVeo3 ? 8 : 5);
  const ratio = str(input.ratio) ?? "9:16";
  const resolution = str(input.resolution) === "1080p" ? "1080p" : "720p";
  // Video reuses the chosen hero image as a reference (design spec Goal A/C).
  const imageUrl = str(input.imageUrl) ?? ctx.referenceImageUrl;
  const imageUrls = Array.isArray(input.imageUrls)
    ? (input.imageUrls as unknown[]).filter((u): u is string => typeof u === "string")
    : undefined;

  yield { type: "progress", note: isVeo3 ? "提交 Veo3 视频任务" : "提交 SeedDance 视频任务" };

  let requestId: string;
  let falModel: string;
  if (isVeo3) {
    falModel = imageUrl ? VEO3_IMAGE_TO_VIDEO : VEO3_TEXT_TO_VIDEO;
    const vInput: Record<string, unknown> = {
      prompt: prompt.slice(0, 4000),
      aspect_ratio: RATIO_TO_VEO[ratio] ?? "9:16",
      duration: toVeoDuration(duration),
      resolution,
      generate_audio: true,
    };
    if (imageUrl) vInput.image_url = imageUrl;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ({ request_id: requestId } = await fal.queue.submit(falModel, { input: vInput as any }));
  } else {
    falModel = SEEDANCE_MODEL;
    const sInput: Record<string, unknown> = {
      prompt: prompt.slice(0, 2460) + " No subtitles. No burned-in captions.",
      duration: toSeedDuration(duration),
      resolution,
      aspect_ratio: RATIO_TO_SEED[ratio] ?? "9:16",
      generate_audio: true,
    };
    if (imageUrls?.length) sInput.image_urls = imageUrls;
    else if (imageUrl) sInput.image_urls = [imageUrl];
    ({ request_id: requestId } = await fal.queue.submit(falModel, { input: sInput }));
  }

  // Hand the requestId up — the loop persists it on the step and pauses for the
  // client to poll /api/video-status, then resumes via /api/agent/run/observe.
  yield { type: "pending", requestId, model: falModel, meta: { videoModel: model, ratio, duration } };
}

// ── Registry ─────────────────────────────────────────────────────────────────

export const TOOL_REGISTRY: Record<string, AgentTool> = {
  upload_reference: {
    name: "upload_reference",
    description:
      "Use the product/reference image the user already attached. The image is uploaded to the CDN before the run; reference it by passing imageUrl in later steps. No action needed if no image was attached.",
    inputHint: "{ }",
    estimateCost: () => 0,
    billable: false,
    // Upload happens client-side (File → fal CDN) before the run; this tool is a
    // no-op placeholder for planner awareness. If ever invoked, it just confirms.
    async *invoke(_input, ctx) {
      yield {
        type: "result",
        output: { imageUrl: ctx.referenceImageUrl ?? null },
      };
    },
  },
  expand_prompt: {
    name: "expand_prompt",
    description:
      "Expand a short brief into a full, commercial-grade image OR video prompt using the platform/market/conversion framework. ALWAYS call this before generate_image / generate_video to get a strong prompt. For multiple visual directions, call it once per direction with a different variantNote.",
    inputHint:
      "{ userInput, deliverable, platform, style?, mood?, audience?, ratio?, variantNote?, imageModel?('gpt-image-2'|'veo3'|'seeddance'), imageUrl? }",
    estimateCost: () => 0,
    billable: false,
    invoke: expandPrompt,
  },
  generate_image: {
    name: "generate_image",
    description:
      "Generate 1–4 e-commerce images from an expanded prompt via GPT Image 2. Pass imageUrl to edit/restyle the attached product photo (image-to-image); omit it for text-to-image. Each image lands on the canvas.",
    inputHint: "{ prompt, ratio?, numImages?(1-4), imageQuality?, imageUrl? }",
    estimateCost: (input, ctx) => {
      const deliverable = str(input.deliverable);
      const unit = deliverable === "白底主图" ? IMAGE_COST_WHITE_BG : IMAGE_COST;
      const count = Math.min(Math.max(1, Number(input.numImages) || 1), 4);
      void ctx;
      return unit * count;
    },
    billable: true,
    invoke: generateImage,
  },
  generate_detail_page: {
    name: "generate_detail_page",
    description:
      "Generate a full multi-section product detail page (详情图): 8 sections for domestic (中文) or 6 for international. Each section is a portrait panel; they land on the canvas as a column. Pass imageUrl to keep the real product identical across sections.",
    inputHint: "{ productDesc, imageUrl?, imageQuality? }",
    estimateCost: (_input, ctx) => {
      const n = ctx.ecomType === "international" ? 6 : 8;
      return DETAIL_PAGE_PER_SECTION * n;
    },
    billable: true,
    invoke: generateDetailPage,
  },
  generate_video: {
    name: "generate_video",
    description:
      "Generate a short commercial video from an expanded prompt. model='seeddance' for 种草/reference-to-video (reuse a chosen image via imageUrl), model='veo3' for cinematic main-image video. Submitted to a queue; the result is polled and appears when ready.",
    inputHint: "{ prompt, model('seeddance'|'veo3'), duration?, ratio?, resolution?, imageUrl? }",
    estimateCost: (input) => (str(input.model)?.toLowerCase() === "veo3" ? VEO3_COST : SEEDANCE_COST),
    billable: true,
    invoke: generateVideo,
  },
};

/** Dispatcher: one map lookup. Throws on an unknown tool (planner output is validated). */
export function getTool(name: string): AgentTool | null {
  return TOOL_REGISTRY[name] ?? null;
}

/** The tool catalog handed to the planner LLM (name · description · input shape). */
export function toolCatalogForPlanner(): string {
  return Object.values(TOOL_REGISTRY)
    .map((t) => `- ${t.name}: ${t.description}\n    input: ${t.inputHint}`)
    .join("\n");
}
