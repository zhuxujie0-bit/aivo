// ================================================================================
// Multi-step image-prompt reasoning pipeline ("深入思考" / Deep Think)
// --------------------------------------------------------------------------------
// The default image path in /api/expand-prompt is a SINGLE GPT call. When the user
// flips the「深入思考」toggle, we instead run a multi-pass reasoning chain (same
// spirit as runVideoScriptPipeline's PLAN→WRITE→CRITIQUE) so the model thinks
// harder before committing to a prompt. Four passes, all reusing OPENAI_TEXT_MODEL:
//   A) ANALYZE   — reason about the product, the target market/platform, the
//                  audience psychology and the strongest 卖点 (selling points).
//   B) STRATEGY  — turn that analysis into a concrete VISUAL strategy: scene,
//                  composition, lighting, color, focal point, what to emphasize.
//   C) WRITE     — expand the strategy into the final, strong image prompt in
//                  exactly the format the system prompt demands.
//   D) CRITIQUE  — self-check the draft against the brief + the system prompt's
//                  quality bar (realism / specificity / market fit) and rewrite
//                  any weakness, returning the corrected final prompt.
//
// Each pass degrades gracefully: if a pass returns empty, the previous good draft
// is kept, so the route never gets an empty prompt from a transient blip. The
// single-call path in route.ts is untouched — this only runs when deepThink:true.
// ================================================================================

import type OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";

// NOTE: these pipeline calls hit OPENAI_TEXT_MODEL directly with NO failover, so we
// do NOT pass a custom temperature — a reasoning-family model would 400 and hard-break
// this paid path. Output language is enforced by the hard directive in the prompt.

// OpenAI chat content-part shapes (text + vision) — mirrors route.ts so the
// reference image (if any) rides along on every reasoning pass.
type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ImageDeepThinkInput {
  openai: OpenAI;
  systemPrompt: string; // built by buildCOTSystemPrompt() — same one the single call uses
  userText: string; // the assembled brief (Product brief + platform/style/… lines)
  // For reference-image (image-to-image) requests the brief is sent as a multipart
  // message with the uploaded photo attached, so the model can SEE the product.
  userContent: string | ContentPart[];
  hasReferenceImage: boolean;
}

type ChatMessages = Parameters<OpenAI["chat"]["completions"]["create"]>[0]["messages"];

// Append an instruction to whatever the brief is (string or multipart with image),
// so each pass keeps the reference image in view while adding its own task text.
function withInstruction(
  userContent: string | ContentPart[],
  instruction: string,
): string | ContentPart[] {
  if (typeof userContent === "string") return `${userContent}\n${instruction}`;
  return [...userContent, { type: "text", text: instruction }];
}

// ── Pass A: ANALYZE ──────────────────────────────────────────────────────────
async function analyze(input: ImageDeepThinkInput): Promise<string> {
  const { openai, systemPrompt, userContent, hasReferenceImage } = input;

  const analyzeInstruction = `
============================
任务（第一步 / STEP A — 只做分析，先不写提示词）
============================
先把这次创作彻底想清楚。${hasReferenceImage ? "结合上传的参考产品图，" : ""}用简洁要点分析：
- 产品本身：它是什么、核心卖点/差异化在哪、最该被放大的一个亮点。${hasReferenceImage ? "（从参考图读出真实颜色、材质、形状、包装文字）" : ""}
- 目标市场与平台：这个市场/平台的视觉偏好、用户在这里期待看到什么、什么样的画面更易转化。
- 目标受众心理：他们的购买动机、痛点、被什么样的画面打动。
- 转化钩子：这张图要在 3 秒内让人产生什么感受/行动。

只输出分析要点（简短列表即可），不要写最终图片提示词，不要前缀解释。`;

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: withInstruction(userContent, analyzeInstruction) as never },
    ] as ChatMessages,
    max_completion_tokens: 900,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

// ── Pass B: STRATEGY ─────────────────────────────────────────────────────────
async function strategize(input: ImageDeepThinkInput, analysis: string): Promise<string> {
  const { openai, systemPrompt, userText } = input;

  const strategyInstruction = `
============================
任务（第二步 / STEP B — 定视觉策略，仍不写最终提示词）
============================
基于下面的分析，定出这张图的【视觉执行策略】。用简短要点写清楚：
- 核心场景 / 画面构思（一句话主旨）
- 构图与视角（主体位置、景别、相机角度、画幅利用）
- 光线设计（方向、质感、色温、明暗层次）
- 色彩与氛围（主色、点缀色、整体情绪）
- 焦点与取舍（最该突出什么、什么要弱化/留白）
- 若有人物：真实质感方向（皮肤/发丝/神态，反AI感）

只输出策略要点，不要写成最终图片模型提示词，不要前缀解释。

【上一步分析】
${analysis}`;

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      // Keep the original brief in context so product/subject details survive.
      { role: "user", content: userText },
      { role: "assistant", content: analysis },
      { role: "user", content: strategyInstruction },
    ] as ChatMessages,
    max_completion_tokens: 900,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

// ── Pass C: WRITE ────────────────────────────────────────────────────────────
async function writePrompt(input: ImageDeepThinkInput, strategy: string): Promise<string> {
  const { openai, systemPrompt, userContent } = input;

  const writeInstruction = `
============================
任务（第三步 / STEP C — 写最终提示词）
============================
下面是已确认的视觉策略。请把它落成一条**最终可直接使用的图片模型提示词**，严格遵守系统提示里要求的输出格式、语言、长度与质量基线（镜头/光线/真人质感/具体颜色/文字加引号等）。
把策略里定下的场景、构图、光线、色彩、焦点都具体化为可执行的画面描述。${input.hasReferenceImage ? "保留参考产品的真实外观（颜色/材质/形状/包装文字），只改它周围的场景。" : ""}

只输出最终提示词文本，不要前缀、不要解释、不要 markdown 代码块、不要步骤标签。

【已确认视觉策略】
${strategy}`;

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: withInstruction(userContent, writeInstruction) as never },
    ] as ChatMessages,
    max_completion_tokens: 1200,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

// ── Pass D: SELF-CRITIQUE ────────────────────────────────────────────────────
async function critiqueAndFix(input: ImageDeepThinkInput, draft: string): Promise<string> {
  const { openai, systemPrompt } = input;

  const critiqueInstruction = `
============================
任务（第四步 / STEP D — 自查并改写为更强的提示词）
============================
下面是上一步生成的图片提示词。请对照本次简报和系统提示里的质量标准逐项自查并改写，使其更强：
1. 是否精准命中产品卖点与目标平台/市场的视觉偏好？不够就强化。
2. 是否足够具体？把"漂亮/高级/vibrant"这类空词换成可执行的具体描述（具体颜色、具体光线方向与质感、具体镜头与景深、具体构图）。
3. 真实感：若有人物，皮肤/发丝/光线/神态是否真实反AI（见系统提示§真人质感）？画面是否像真实商业摄影而非AI塑料感？
4. 是否完全符合系统提示要求的输出格式、语言、长度？画面文字是否都加了引号？

保留正确的部分，只把弱的地方改强。最终仍是**一条**可直接使用的提示词。
只输出改写后的最终提示词文本，不要解释、不要前缀、不要 markdown。

【待自查提示词】
${draft}`;

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: critiqueInstruction },
    ] as ChatMessages,
    max_completion_tokens: 1200,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

/**
 * Runs the 4-pass deep-think image-prompt pipeline and returns the final prompt.
 * Mirrors runVideoScriptPipeline's graceful degradation: a blank pass never wipes
 * out a good earlier draft. Throws only if the WRITE pass yields nothing at all.
 */
export async function runImageDeepThinkPipeline(input: ImageDeepThinkInput): Promise<string> {
  // A — ANALYZE (best-effort; an empty analysis just means STRATEGY works off the brief)
  const analysis = await analyze(input);

  // B — STRATEGY (best-effort; falls back to a direct write off the brief)
  const strategy = await strategize(input, analysis || "（无显式分析，直接根据简报构思）");

  // C — WRITE (the load-bearing pass — must produce something)
  let draft = await writePrompt(input, strategy || "（无显式策略，直接根据简报生成强提示词）");
  if (!draft) {
    throw new Error("LLM returned empty output (deep-think write pass)");
  }

  // D — SELF-CRITIQUE (best-effort; keep the write draft if critique blips)
  try {
    const fixed = await critiqueAndFix(input, draft);
    if (fixed) draft = fixed;
  } catch {
    // keep the write-pass draft
  }

  return draft;
}
