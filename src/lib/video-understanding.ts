// ── 视频「意图理解 + 研究规划」前置步(对标 Claude-Code 式:先懂用户,再动手)────────────
//
// 视频生成在跑「AI 编剧分镜」之前,先做一次轻量的【理解】:把用户那句口语化的简报解析成
// 结构化意图——这到底是不是一个真要做视频的请求(还是闲聊/提问)、真正的主体是什么(从
// 「帮我给加拿大甜虾做个30秒抖音种草视频」里抽出干净的「加拿大甜虾」,而不是把整句话当产品)、
// 视频目标/受众/要打的卖点、以及【哪些是模型自己也吃不准、需要先上网核实】的东西。
//
// 产出 needsGrounding + groundingQuery 后,路由再决定是否调 image-grounding 的 groundProductFromWeb
// 去【真·联网图搜】拿到产品真实外观(和照片生成同一套反幻觉机制),把 appearance 喂回编剧 + 首帧。
//
// 纯 LLM、不出图、不联网(联网在路由里按本步的判断单独跑)。失败时 fail-soft:退化成
// intent=video + subject=brief,让分镜照常进行,绝不卡住用户。

import { chatCompletionWithFallback } from "@/lib/llm";

export interface VideoUnderstanding {
  /** 这一轮是真要做视频(video)还是闲聊/提问(chat,→ 文字回答、不出分镜)。 */
  intent: "video" | "chat";
  /** intent==="chat" 时的口语化回答(中文/英文跟随 language)。 */
  reply?: string;
  /** 干净的视频主体(产品名/品牌/场所),已从口语简报里剥离「做个…视频」之类的指令噪声。 */
  subject: string;
  /** 视频目标(种草转化/品牌调性/活动告知…),一句话。 */
  videoGoal: string;
  /** 目标受众,一句话。 */
  audience: string;
  /** 要在片中打出的真实卖点/要点(只要客观事实,不编数字)。 */
  keyPoints: string[];
  /** 模型自己吃不准、需要先核实的实体/事实(用于提示「为何要联网」)。 */
  uncertainties: string[];
  /** 是否需要【联网图搜】核实产品真实外观(仅当 subject 是「具体实物产品、易被画错」时为 true)。 */
  needsGrounding: boolean;
  /** 联网核查用的检索词(一般就是 subject 的精确品名)。 */
  groundingQuery: string;
  /** 给用户看的一句话「我的理解 + 计划」。 */
  planSummary: string;
}

function stripJson(text: string): string {
  return (text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
}
function parseObj(text: string): Record<string, unknown> | null {
  const t = stripJson(text);
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as Record<string, unknown>; } catch { return null; }
}
const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const asStrArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()).slice(0, 8) : [];

function buildPrompt(opts: { platform?: string; durationS?: number; language: string }): string {
  const lang = opts.language || "中文";
  return (
    `你是短视频「需求理解官」。用户给了一句口语化的视频需求,你要在导演开始写分镜之前,先把它彻底理解透。\n` +
    `平台:${opts.platform || "未指定"};目标时长:${opts.durationS ? opts.durationS + "秒" : "未指定"};输出语言:${lang}。\n\n` +
    `(用户已在设置里选好平台与时长——见上,所以【绝不要】再追问平台/时长。)\n` +
    `请结合【对话历史】与本轮这句话,按【优先级从上到下】判断 intent:\n` +
    `1) 本轮是纯打招呼/寒暄/问候/道谢/闲聊/与做视频无关的话(你好、在吗、hi、谢谢、嗯…)→ intent=chat,【即使对话历史里有产品或主体,也绝不把它当成本轮要做的视频、subject 留空】;reply 友好地用一句话问用户想做什么主体/产品的视频。\n` +
    `2) 本轮给出了拍摄主体/产品名(哪怕只一个词,如「普陀山手串」)→ intent=video,直接生成,【不要】回问「你是想做…吗」。\n` +
    `3) 本轮是对【上一轮你的提问】的确认/接话(是、对、可以、就这个、继续、用它…)→ intent=video,主体从对话历史里取最近那个【用户想做视频的】主体。\n` +
    `4) 其它(看不出要做视频、也没有主体)→ intent=chat,reply 请用户给出主体。\n` +
    `抽取主体 subject(仅 intent=video 时填,chat 一律留空):本轮有主体用本轮;本轮是确认/接话才从历史取最近主体。剥掉「帮我做个/生成/30秒/小红书/视频」之类指令噪声,只留真正主体。例:「帮我给加拿大北极甜虾做个30秒抖音种草视频」→「加拿大北极甜虾」。\n` +
    `5) 规划:videoGoal(视频目标)、audience(目标受众)、keyPoints(要打的真实卖点/要点,只要客观事实,别编数字)。\n` +
    `6) 找不确定项 uncertainties:列出你自己也吃不准、容易画错或说错的实体/事实(尤其是「这个具体产品长什么样」)。\n` +
    `7) 决定是否联网 needsGrounding:【仅当】subject 是一个【具体的实物产品】、且它真实外观容易被AI画成该品类的刻板印象时(典型:带产地/品种/品类限定的食品/生鲜/特产/工业品,如 加拿大海参、阿拉斯加帝王蟹、某型号产品)→ true,并给出检索词 groundingQuery(精确品名)。若主体是品牌/场所/服务/抽象概念,或外观无歧义 → false。\n` +
    `8) planSummary:用一句「我理解你想要…,计划…」概括,给用户看。\n\n` +
    `只输出 JSON(不要解释、不要 markdown):\n` +
    `{"intent":"video|chat","reply":"(chat 时填,${lang})","subject":"...","videoGoal":"...","audience":"...","keyPoints":["..."],"uncertainties":["..."],"needsGrounding":true|false,"groundingQuery":"...","planSummary":"..."}`
  );
}

/**
 * 理解用户的视频简报。纯 LLM。任何失败 fail-soft → intent=video + subject=brief(让分镜照常跑)。
 */
export async function understandVideoBrief(
  brief: string,
  opts: { platform?: string; durationS?: number; language?: string; history?: { role: string; text: string }[] } = {},
): Promise<VideoUnderstanding> {
  const language = opts.language || "中文";
  const fallback: VideoUnderstanding = {
    intent: "video",
    subject: brief.trim(),
    videoGoal: "",
    audience: "",
    keyPoints: [],
    uncertainties: [],
    needsGrounding: false,
    groundingQuery: brief.trim(),
    planSummary: "",
  };
  if (!brief.trim()) return fallback;

  try {
    // 对话历史(前面几轮)喂给意图门,让「是/对/这个」这类确认能解析到上一轮的主体,
    // 也让「普陀山手串」这种裸主体名结合上下文被判为生成而不是反复追问。
    const historyMsgs = (opts.history ?? [])
      .filter((h): h is { role: string; text: string } => !!h && typeof h.text === "string" && !!h.text.trim())
      .slice(-12)
      .map((h) => ({ role: (h.role === "assistant" ? "assistant" : "user") as "assistant" | "user", content: h.text.trim() }));
    const res = await chatCompletionWithFallback({
      messages: [
        { role: "system", content: buildPrompt({ platform: opts.platform, durationS: opts.durationS, language }) },
        ...historyMsgs,
        { role: "user", content: brief.trim() },
      ],
      max_completion_tokens: 900,
    });
    const obj = parseObj(res.choices[0]?.message?.content ?? "");
    if (!obj) return fallback;

    const intent = obj.intent === "chat" ? "chat" : "video";
    const subject = asStr(obj.subject) || brief.trim();
    const groundingQuery = asStr(obj.groundingQuery) || subject;
    return {
      intent,
      reply: asStr(obj.reply) || undefined,
      subject,
      videoGoal: asStr(obj.videoGoal),
      audience: asStr(obj.audience),
      keyPoints: asStrArr(obj.keyPoints),
      uncertainties: asStrArr(obj.uncertainties),
      // 只有「视频」意图 + 模型判定需要、且有检索词时才联网,避免给品牌/场所瞎搜。
      needsGrounding: intent === "video" && obj.needsGrounding === true && !!groundingQuery,
      groundingQuery,
      planSummary: asStr(obj.planSummary),
    };
  } catch {
    return fallback;
  }
}
