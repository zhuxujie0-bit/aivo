// Agent Mode planner (design spec §1.2 / §6 — Plan-and-Execute MVP).
//
// One LLM call (GPT-5.4 via OPENAI_TEXT_MODEL — same convention as
// /api/expand-prompt) turns a high-level user goal into a LINEAR plan of tool
// invocations. The executor (loop.ts) then walks the steps in order. Planning
// once (not every step) caps cost and keeps the run predictable — the MVP trade.
//
// The planner is handed the tool catalog (name · description · input shape) from
// tools.ts verbatim, exactly like Claude Code hands the tool schema to the model
// (§1.1). It returns strict JSON: { plan: string[], steps: PlannedStep[] }.
//
// Reuses the Chain-of-Thought authoring style of src/lib/prompt-framework.ts:
// reason about deliverables → platform → dependencies, THEN emit the plan.

import OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import { toolCatalogForPlanner, getTool } from "@/lib/agent/tools";

let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL }));

export interface PlannedStep {
  tool: string; // a registry tool name
  title: string; // human label for the timeline ("生成小红书主图 ×3")
  input: Record<string, unknown>; // the typed input for the tool
}

export interface PlanResult {
  plan: string[]; // human-readable deliverable list (shown as the plan banner)
  steps: PlannedStep[]; // ordered tool invocations
}

export interface PlannerContext {
  goal: string;
  ecomType: "domestic" | "international";
  outputLanguage: string;
  hasReferenceImage: boolean;
  /** Default platform/deliverable hints from the current UI workflow state, if any. */
  platformHint?: string;
  deliverableHint?: string;
}

export function buildPlannerSystemPrompt(ctx: PlannerContext): string {
  const market = ctx.ecomType === "domestic" ? "中国电商 (China e-commerce)" : "海外电商 (Western e-commerce)";
  const detailSections = ctx.ecomType === "domestic" ? 8 : 6;

  return `你是 ENGINTEL 电商创意智能体的「规划器」(planner)。你的工作：把用户的一句高层目标，拆解成一条**线性、可执行**的工具调用计划。本平台用 AI 生成电商图片/视频。

# 思维链 (Chain of Thought) —— 先想，再输出
1. 判断用户到底要哪些「交付物」(deliverables)：主图？一套种草套图？详情图？视频？各几张/几条？
2. 判断市场：当前是 **${market}**。详情图按 ${detailSections} 个 section 生成。
3. 排出**依赖顺序**：每个生成步骤前，必须先用 expand_prompt 把简短目标扩写成强提示词；视频通常复用前面生成的某张主图作为参考 (imageUrl)；详情图复用产品描述。
4. 把计划落成有序的工具调用列表。

# 可用工具 (tool registry) —— 只能用下面这些，名字必须完全一致
${toolCatalogForPlanner()}

# 硬性规则
- **expand_prompt 不产生算力消耗**；只有 generate_image / generate_detail_page / generate_video 消耗算力。规划要克制，别堆无意义的步骤。
- 每个 generate_image / generate_video 步骤前，**必须**有一个对应的 expand_prompt 步骤产出提示词。由于这是线性计划、执行器会把上一步 expand_prompt 的产物 (expandedPrompt) 自动填进紧随其后的 generate 步骤的 prompt 字段——所以 generate 步骤的 input 里 **prompt 可以留空字符串 ""**，执行器会回填。
- 需要多个不同视觉方向时（例如「3 个不同方向的主图」），就重复「expand_prompt(带不同 variantNote) → generate_image」这一对，每个方向一对。
- 视频步骤：model 用 'seeddance'（种草/参考图生视频，常见）或 'veo3'（主图视频/电影感）。视频若要复用前面的主图，把 imageUrl 留空 ""——执行器会自动用最近一次生成的第一张图回填。
- ${ctx.hasReferenceImage ? "用户**已上传**产品参考图。图片生成/详情图/视频应通过 imageUrl 复用它（input 里 imageUrl 留空 \"\"，执行器回填上传图）。" : "用户**没有**上传参考图，走文生图路径（不要写 imageUrl）。"}
- 简单目标（例如「做一张亚马逊白底主图」）就给**最小计划**：expand_prompt → generate_image（deliverable 设为 \"白底主图\"），一对即可。别过度规划。
- 不要规划 evaluate / 评估步骤（Phase 1 用启发式判定，不在计划里）。
- 总步骤数不要超过 10。

# deliverable 取值（用于成本计算，必须用这些中文词之一）
产品主图 | 详情图 | 白底主图 | 产品单图 | 主图视频 | 种草视频 | 品牌宣传

# 输出格式 —— 只输出合法 JSON，禁止 markdown 代码围栏、禁止任何解释/前言
{
  "plan": ["用一句中文描述每个交付物，给用户看", "..."],
  "steps": [
    { "tool": "expand_prompt", "title": "扩写小红书主图提示词", "input": { "userInput": "<目标>", "deliverable": "产品主图", "platform": "小红书", "variantNote": "动感方向" } },
    { "tool": "generate_image", "title": "生成小红书主图", "input": { "deliverable": "产品主图", "ratio": "3:4", "numImages": 1, "prompt": "" } }
  ]
}

用户目标（原文）：${ctx.goal}
${ctx.platformHint ? `UI 当前平台提示：${ctx.platformHint}` : ""}
${ctx.deliverableHint ? `UI 当前交付物提示：${ctx.deliverableHint}` : ""}`;
}

/**
 * Run the planner. Returns a validated PlanResult, or throws a friendly error.
 * Defensive: strips code fences, validates every step's tool exists in the
 * registry, drops malformed steps, and guarantees a non-empty plan.
 */
export async function runPlanner(ctx: PlannerContext): Promise<PlanResult> {
  const system = buildPlannerSystemPrompt(ctx);

  const response = await getOpenAI().chat.completions.create({
    model: OPENAI_TEXT_MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: ctx.goal },
    ],
    max_completion_tokens: 1600,
  });

  let raw = response.choices[0]?.message?.content?.trim() ?? "";
  if (!raw) throw new Error("规划失败：模型返回为空");
  raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();

  // Refusal guard — mirror the detail-page route's "无法处理" handling (§7).
  if (
    !raw.startsWith("{") &&
    (raw.toLowerCase().includes("sorry") ||
      raw.toLowerCase().includes("can't") ||
      raw.toLowerCase().includes("cannot"))
  ) {
    throw new Error("无法规划该目标，请换一种方式描述你想要的电商素材。");
  }

  let parsed: { plan?: unknown; steps?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("规划结果解析失败，请重试或简化目标描述。");
  }

  const plan = Array.isArray(parsed.plan)
    ? (parsed.plan as unknown[]).filter((p): p is string => typeof p === "string")
    : [];

  const rawSteps = Array.isArray(parsed.steps) ? (parsed.steps as unknown[]) : [];
  const steps: PlannedStep[] = [];
  for (const s of rawSteps) {
    if (!s || typeof s !== "object") continue;
    const obj = s as Record<string, unknown>;
    const tool = typeof obj.tool === "string" ? obj.tool : "";
    if (!getTool(tool)) continue; // drop unknown tools — never dispatch a name the registry doesn't have
    const title = typeof obj.title === "string" && obj.title.trim() ? obj.title : tool;
    const input = obj.input && typeof obj.input === "object" ? (obj.input as Record<string, unknown>) : {};
    steps.push({ tool, title, input });
  }

  if (!steps.length) throw new Error("规划未产出可执行步骤，请重试或简化目标。");

  // If the model gave steps but no human plan list, synthesize one from titles.
  const finalPlan = plan.length ? plan : steps.map((s) => s.title);

  return { plan: finalPlan, steps };
}
