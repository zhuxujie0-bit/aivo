// ── 数字人主播宣传片 · 空间照片智能识别 ───────────────────────────────────────
// 用户上传一批酒店空间照,这里用视觉模型把每张归类到一个空间标签(大堂/客房/餐厅…),
// 前端拿来自动填标签,用户再微调。目的:省去手动逐张打标(更直觉),且让编剧 LLM 真正
// "知道"每张图是哪类空间(脚本/排镜更准)。
//
// 关键约束:直连 OpenAI gpt-4o(视觉),而非走 chatCompletionWithFallback —— 因为线上
// 默认 LLM 是 DeepSeek 文本模型,拿不了图;服务器在新加坡,可直连 OpenAI。识别失败
// 一律降级返回空标签(前端回退到手动打标),绝不阻断上传流程。
import { NextRequest } from "next/server";
import OpenAI from "openai";

export const runtime = "nodejs";
export const maxDuration = 60;

// 允许的空间标签(与前端 HOTEL_SPACE_CHIPS 保持一致)+ 兜底"其他"。
const SPACE_LABELS = ["大堂", "客房", "餐厅", "宴会厅", "会议室", "泳池", "外观", "健身房", "SPA", "前台", "其他"] as const;
const VISION_MODEL = process.env.OPENAI_VISION_MODEL || "gpt-4o";

let _client: OpenAI | null = null;
function client(): OpenAI {
  return (_client ??= new OpenAI({
    apiKey: process.env.OPENAI_IMAGE_API_KEY || process.env.OPENAI_API_KEY,
    // 与 openai-image.ts 完全相同的接入路径(线上已验证可用):OPENAI_IMAGE_BASE_URL 或直连
    // api.openai.com。【绝不】回退到 OPENAI_BASE_URL —— 线上它常被设成 DeepSeek/代理基址(供
    // 文本 LLM 用),gpt-4o 视觉打到那里会失败 → 识别降级为空标签。这正是"线上识别不出来"的根因。
    baseURL: process.env.OPENAI_IMAGE_BASE_URL || "https://api.openai.com/v1",
  }));
}

export async function POST(req: NextRequest) {
  let images: string[] = [];
  try {
    const body = (await req.json()) as { images?: unknown };
    if (Array.isArray(body.images)) images = body.images.filter((u): u is string => typeof u === "string" && !!u).slice(0, 12);
  } catch { /* 空 body → 下面按空处理 */ }

  if (images.length === 0) return Response.json({ labels: [] });

  // 没配 OpenAI key → 直接降级(前端手动打标)。
  if (!(process.env.OPENAI_IMAGE_API_KEY || process.env.OPENAI_API_KEY)) {
    return Response.json({ labels: images.map(() => ""), degraded: true });
  }

  try {
    const prompt =
      `你是酒店空间照片分类助手。下面按顺序给你 ${images.length} 张酒店照片,` +
      `请判断每一张拍的是哪类空间,只能从这个清单里选一个:${SPACE_LABELS.join("、")}。` +
      `严格按输入顺序输出 JSON:{"labels":["大堂","客房",...]},数组长度必须等于 ${images.length},不要解释。`;
    const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [{ type: "text", text: prompt }];
    images.forEach((url) => content.push({ type: "image_url", image_url: { url, detail: "low" } }));

    const res = await client().chat.completions.create({
      model: VISION_MODEL,
      messages: [{ role: "user", content }],
      response_format: { type: "json_object" },
      temperature: 0,
      max_tokens: 300,
    });
    const raw = res.choices[0]?.message?.content || "{}";
    const parsed = JSON.parse(raw) as { labels?: unknown };
    const out = Array.isArray(parsed.labels) ? parsed.labels : [];
    // 归一化:只接受清单里的标签,长度对齐输入(多删少补空)。
    const labels = images.map((_, i) => {
      const v = typeof out[i] === "string" ? (out[i] as string).trim() : "";
      return (SPACE_LABELS as readonly string[]).includes(v) ? v : "";
    });
    return Response.json({ labels });
  } catch (e) {
    console.error("[hotel-promo/classify] 视觉识别失败,降级手动打标:", e);
    return Response.json({ labels: images.map(() => ""), degraded: true });
  }
}
