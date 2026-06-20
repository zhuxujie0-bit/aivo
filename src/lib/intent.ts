// ── Intent routing (Claude-Code-style) ──────────────────────────────────────
// The ENGINTEL 生成框 used to generate an image for EVERY input. Our users are
// non-technical, often older shop owners; when they type "我前面聊了什么 / 怎么用
// / 多少钱" the app would still fire a generation and silently burn 20–30 算力.
//
// This adds a lightweight router in front of generation: small-talk / questions
// → a short text reply (0 算力); a real generation request → generate as before.
//
// CORE PRINCIPLE — BIAS TO GENERATE (asymmetric risk). For a novice user,
// "typed a product but got no image" is far worse than "got one extra image".
// So we only answer with text when the input is CLEARLY chit-chat; whenever we
// are unsure we return `generate`. The classifier failing must NEVER block a
// generation, so every error path falls back to `{ intent: "generate" }`.

import OpenAI from "openai";
import { OPENAI_TEXT_MODEL } from "@/lib/openai-model";
import {
  type HistoryTurn,
  type AssetEntry,
  buildAssetManifest,
  snippet,
} from "@/lib/chat-history";

// Singleton OpenAI client — same pattern as /api/expand-prompt so we don't open
// a new connection per request.
let _openai: OpenAI | null = null;
const getOpenAI = () => (_openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL }));

export type IntentResult =
  | { intent: "generate" }
  | { intent: "chat"; reply: string };

export type RouteIntentArgs = {
  userInput: string;
  history?: HistoryTurn[];
  assetList?: AssetEntry[];
  outputLanguage?: string;
};

// How many recent turns to replay as plain text. We deliberately do NOT use
// vision here: classifying intent + recalling "之前聊了什么" only needs the text,
// and skipping image_url parts keeps this call fast (it runs on every send).
const RECENT_TURNS_FOR_INTENT = 8;

// Turn the page's compact `history` into a short plain-text transcript such as
//   用户：红色口红 喜庆背景
//   助手：生成了图3（红色口红，金色丝绸背景…）
// Only the most-recent turns are kept; older context is already implicit in what
// the user is asking now, and a long transcript would only slow the router.
function buildHistoryText(history: HistoryTurn[]): string {
  const recent = history.slice(-RECENT_TURNS_FOR_INTENT);
  const lines: string[] = [];
  for (const t of recent) {
    if (t.role === "user") {
      const txt = snippet(t.text, 120);
      if (txt) lines.push(`用户：${txt}`);
      continue;
    }
    // assistant
    const refs = t.imageRefs ?? [];
    if (refs.length) {
      const labels = refs.map((r) => r.label).join("、");
      lines.push(`助手：生成了${labels}（${snippet(refs[0]?.prompt, 100) || "已生成图片"}）`);
    } else {
      const txt = snippet(t.text, 120);
      lines.push(`助手：${txt || "（已回复）"}`);
    }
  }
  return lines.join("\n");
}

function buildSystemPrompt(outputLanguage: string): string {
  return `你是 ENGINTEL 电商图片/视频生成助手的"意图路由器"，同时也是一个友好、耐心的客服。
你的用户大多是不太懂电脑、年纪较大的店主。请用最朴实、温暖的语气。

你的任务：判断用户这一句话是想【生成图片/视频(generate)】，还是只是【聊天/提问(chat)】。

【判定规则 —— 默认 generate，宁可多生成也不要漏生成】
- 默认就是 generate。只有在以下情况、并且话里【没有任何产品名或画面描述】时，才算 chat：
  · 寒暄、客套（你好、谢谢、在吗）
  · 问怎么用、要花多少钱/算力、你能做什么、有什么功能
  · 问之前聊了什么、我做过哪些图、回看历史
  · 对已生成的结果做评论、夸奖或单纯抱怨（"这张不错""好看"），但没有提出新的修改要求
- 只要出现产品词（哪怕只有"口红""手机壳"两个字）、场景/风格描述、或修改/编辑指令（"换个角度""背景换白底""再来一张""加点喜庆"）→ 一律 generate。
- 拿不准、看不懂、含糊不清 → 一律 generate。

【如果是 chat】
- 用${outputLanguage}简短、温暖地回答（必要时用上面的历史帮用户回忆）。
- 回答末尾轻轻引导去生成，例如："想生成图就直接描述产品，比如『红色口红 喜庆背景』。"
- 不要长篇大论，两三句话即可。

【输出格式 —— 只输出严格 JSON，不要任何解释、不要代码围栏】
- 要生成时：{"intent":"generate"}
- 只是聊天时：{"intent":"chat","reply":"你的回答"}`;
}

// Defensive JSON parse: models sometimes wrap output in ```json fences or add a
// stray leading word. Strip fences, then parse. Returns null on any failure so
// the caller can apply the safe `generate` fallback.
function parseIntent(raw: string): IntentResult | null {
  if (!raw) return null;
  let s = raw.trim();
  // Strip a leading/trailing ``` or ```json fence if present.
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  // If there's surrounding prose, grab the first {...} block.
  if (!s.startsWith("{")) {
    const m = s.match(/\{[\s\S]*\}/);
    if (m) s = m[0];
  }
  try {
    const obj = JSON.parse(s) as { intent?: unknown; reply?: unknown };
    if (obj.intent === "chat") {
      const reply = typeof obj.reply === "string" ? obj.reply.trim() : "";
      // A "chat" with no usable reply is useless — fall back to generate rather
      // than answering the user with an empty bubble.
      if (!reply) return null;
      return { intent: "chat", reply };
    }
    if (obj.intent === "generate") return { intent: "generate" };
    // Any other / missing intent → let the caller fall back to generate.
    return null;
  } catch {
    return null;
  }
}

// Classify a single user input. ALWAYS resolves (never throws): on any error or
// unparseable output it returns `{ intent: "generate" }` so a classifier hiccup
// can never stop a paying user from getting their image.
export async function routeIntent(args: RouteIntentArgs): Promise<IntentResult> {
  const { userInput, history = [], assetList = [], outputLanguage } = args;
  const lang = outputLanguage === "中文" ? "中文" : (outputLanguage || "中文");

  try {
    const text = userInput?.trim() || "";
    // Nothing to classify but there IS history → treat as a follow-up generation
    // (e.g. user re-sends with only an uploaded image). Bias-to-generate.
    if (!text) return { intent: "generate" };

    const historyText = buildHistoryText(
      Array.isArray(history)
        ? history.filter((t) => t && (t.role === "user" || t.role === "assistant"))
        : [],
    );
    const manifest = buildAssetManifest(
      Array.isArray(assetList) ? assetList.filter((a) => a && a.label && a.url) : [],
    );

    const contextParts: string[] = [];
    if (historyText) contextParts.push(`【最近对话】\n${historyText}`);
    if (manifest) contextParts.push(`【本次会话已生成的图片清单】\n${manifest}`);
    const context = contextParts.join("\n\n");

    const userContent = context
      ? `${context}\n\n【用户最新这句话】\n${text}`
      : `【用户最新这句话】\n${text}`;

    const response = await getOpenAI().chat.completions.create({
      model: OPENAI_TEXT_MODEL,
      messages: [
        { role: "system", content: buildSystemPrompt(lang) },
        { role: "user", content: userContent },
      ],
      max_completion_tokens: 300,
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "";
    return parseIntent(raw) ?? { intent: "generate" };
  } catch {
    // Classification must never block generation — safe fallback.
    return { intent: "generate" };
  }
}
