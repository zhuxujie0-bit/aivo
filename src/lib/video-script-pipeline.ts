// ================================================================================
// Multi-step video-script reasoning pipeline
// --------------------------------------------------------------------------------
// Replaces the old single-shot GPT call for video. Three passes, all reusing
// OPENAI_TEXT_MODEL:
//   A) PLAN       — reason out a tight, timed shot outline with a per-shot
//                   dialogue budget (fixes 语速过快 at the source).
//   B) WRITE      — expand the approved outline into the final production prompt
//                   in exactly the format the video model expects.
//   C) CRITIQUE   — quick self-check that flags/fixes any shot whose line is too
//                   long for its duration, any rushed-speech / AI-feel issue, and
//                   returns the corrected final script.
//
// The IMAGE path does NOT use this — it stays a single call in route.ts.
// ================================================================================

import type OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import { detectLang, type InputLang } from "@/lib/lang";

// NOTE: these pipeline calls hit OPENAI_TEXT_MODEL directly with NO failover, so we
// do NOT pass a custom temperature — a reasoning-family model would 400 and hard-break
// this paid path. Dialogue language is enforced by the hard directive in the prompt.

// ~3.5 Chinese chars (≈2 English words) of spoken line per second of shot,
// leaving room for breaths/pauses. Matches the budget baked into the prompt
// framework's pacing rule.
export const CHARS_PER_SECOND = 3.5;

export interface VideoPipelineInput {
  openai: OpenAI;
  systemPrompt: string;       // built by buildVideoCOTSystemPrompt()
  userText: string;           // the assembled brief (incl. veo3 CTA instruction)
  // For image-reference (image-to-image) requests the brief is sent as a
  // multi-part message with the reference image attached.
  userContent: string | unknown;
  isVeo3: boolean;
  durationSecs: number;
  // Language of the SPOKEN dialogue / 台词 — the user's detected INPUT language
  // ("中文" | "English"), NOT the market/ecomType-derived language. When omitted we
  // detect it from userText. Product decision (Winston): output always matches input.
  promptLang?: InputLang;
  /** @deprecated market-derived language — no longer used for dialogue. */
  outputLanguage?: string;
}

type ChatMessages = Parameters<OpenAI["chat"]["completions"]["create"]>[0]["messages"];

// Dialogue language = detected INPUT language, independent of the market.
const dialogueLangOf = (input: VideoPipelineInput): InputLang =>
  input.promptLang ?? detectLang(input.userText);

// ── Pass A: PLAN ─────────────────────────────────────────────────────────────
async function planOutline(input: VideoPipelineInput): Promise<string> {
  const { openai, systemPrompt, userContent, durationSecs } = input;
  const lang = dialogueLangOf(input);
  const budgetForShot = (s: number) => Math.round(s * CHARS_PER_SECOND);

  const planInstruction = `
============================
任务（第一步 / STEP A — 只做分镜规划，先不写最终提示词）
============================
先为这条 ${durationSecs} 秒视频规划一个紧凑的【时间戳分镜大纲】。每个 beat 写：
- 时间区间（覆盖完整 ${durationSecs} 秒，无空档；单镜 2-4 秒）
- 画面动作 + 镜头运动（一句话）
- 如果该镜头有人物说话：**只给一句很短的台词**，字数必须 ≤ 该镜头秒数 × ${CHARS_PER_SECOND}（例：2秒≤${budgetForShot(2)}字，3秒≤${budgetForShot(3)}字，4秒≤${budgetForShot(4)}字）。台词太长就删短或拆到下一镜。
- 语速/留白备注：标明此镜语速偏慢/自然，或此镜无台词只有动作与音效（要主动安排无台词的安静片段，不要每秒都说话）。

硬性要求：
- 语速必须自然、口语、略偏慢，有停顿留白，绝不赶。
- 不是每个镜头都必须有台词。
- 这一步**只输出分镜大纲**（可用简洁列表），不要写成最终视频模型提示词，不要前缀解释。
${lang !== "中文" ? `\n注：最终成片台词语言为 ${lang}，大纲里的台词可直接用 ${lang} 写。` : ""}`;

  const planUserContent =
    typeof userContent === "string"
      ? `${userContent}\n${planInstruction}`
      : // multipart (image reference): append the plan instruction as a text part
        [
          ...(userContent as Array<unknown>),
          { type: "text", text: planInstruction },
        ];

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: planUserContent as never },
    ] as ChatMessages,
    max_completion_tokens: 1400,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

// ── Pass B: WRITE ────────────────────────────────────────────────────────────
async function writeScript(
  input: VideoPipelineInput,
  outline: string,
): Promise<string> {
  const { openai, systemPrompt, userText, durationSecs } = input;

  const writeInstruction = `
============================
任务（第二步 / STEP B — 写最终提示词）
============================
下面是已确认的分镜大纲。请把它扩写成**最终可直接使用的视频模型提示词**，严格遵守系统提示里要求的输出格式（主体描述块 / 时间戳分镜 / 声音 / 禁止项等）。

扩写时必须严格执行台词预算：每镜台词字数 ≤ 镜头秒数 × ${CHARS_PER_SECOND}。短镜头只给一句很短的话，不能在扩写时把台词写长。保留大纲里"无台词安静片段"的安排。语速写偏慢/自然。

【已确认分镜大纲】
${outline}

只输出最终提示词文本，不要前缀、不要解释、不要 markdown 代码块。`;

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      // The original brief stays in context so product/subject details survive.
      { role: "user", content: userText },
      { role: "assistant", content: outline },
      { role: "user", content: writeInstruction },
    ] as ChatMessages,
    max_completion_tokens: 3000,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

// ── Pass C: SELF-CRITIQUE ────────────────────────────────────────────────────
async function critiqueAndFix(
  input: VideoPipelineInput,
  draft: string,
): Promise<string> {
  const { openai, systemPrompt, durationSecs } = input;

  const critiqueInstruction = `
============================
任务（第三步 / STEP C — 语速自查并修正）
============================
下面是上一步生成的视频提示词。请逐镜检查并**只针对语速/台词长度问题修正**：
1. 每个有台词的镜头：台词字数是否 ≤ 镜头秒数 × ${CHARS_PER_SECOND}？超了就删短，或把多出的内容拆到相邻镜头，必要时微调镜头时长（总时长仍为 ${durationSecs} 秒）。
2. 是否有镜头台词过密、会导致语速过快？有就精简、增加停顿/留白，或把某镜改为无台词只有动作与音效。
3. 语速描述是否为偏慢/自然（不是偏快）？不是就改正。
4. 是否有 AI 念稿感 / 广告腔？有就改得更口语、更像真人随口说。

保留其余所有内容、格式、产品锁定、真人质感（§4d）、口播声明等不变。

只输出修正后的最终提示词文本，不要解释、不要前缀、不要 markdown 代码块。

【待检查提示词】
${draft}`;

  const res = await openai.chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: critiqueInstruction },
    ] as ChatMessages,
    max_completion_tokens: 3000,
  });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

/**
 * Runs the 3-pass video-script pipeline and returns the final production prompt.
 * Each pass degrades gracefully: if a pass returns empty, the previous good
 * draft is kept, so the route never gets an empty script from a transient blip.
 */
export async function runVideoScriptPipeline(
  input: VideoPipelineInput,
): Promise<string> {
  // A — PLAN
  const outline = await planOutline(input);

  // B — WRITE (if planning failed, fall back to a direct write off the brief)
  let draft = await writeScript(input, outline || "（无大纲，直接根据简报生成）");
  if (!draft) {
    throw new Error("LLM returned empty output (write pass)");
  }

  // C — SELF-CRITIQUE (best-effort; keep the write draft if critique blips)
  try {
    const fixed = await critiqueAndFix(input, draft);
    if (fixed) draft = fixed;
  } catch {
    // keep the write-pass draft
  }

  return draft;
}
