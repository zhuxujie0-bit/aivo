// ── /api/video-storyboard — AI 编剧分镜(best-of-N + 评优)SSE 路由 ───────────────
//
// 视频生成「确认需求 → 编剧分镜」这一步的后端。接收用户简报,调 generateStoryboards()
// 跑题材分流 + best-of-N 候选 + 评优,把进度(编剧中/评优中)和最终 top-K 分镜以 SSE 流式
// 推给前端。纯 LLM 调用,不出图、不出视频、不扣算力(和旧的 expand-prompt 准备步一样免费)。
//
// 已在 src/proxy.ts 的 PROTECTED_PREFIXES 注册(需登录 szyqai_auth)。

import { NextRequest } from "next/server";
import { generateStoryboards, type StoryboardEvent } from "@/lib/video-storyboard";
import { understandVideoBrief } from "@/lib/video-understanding";
import { groundProductFromWeb } from "@/lib/image-grounding";
import type { ScreenwriterCtx, PresenterMode } from "@/lib/video-genres";
import { safeClientMessage } from "@/lib/client-error";
import { detectLang } from "@/lib/lang";

const PRESENTER_MODES: PresenterMode[] = ["product", "real-host", "real-scene", "digital-host"];
const asPresenter = (v: unknown): PresenterMode | undefined =>
  typeof v === "string" && (PRESENTER_MODES as string[]).includes(v) ? (v as PresenterMode) : undefined;

export const maxDuration = 180; // 理解(~5s)+ 联网核查产品真实外观(~20s)+ best-of-N 编剧 + 评优

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

const asStr = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const asStrArr = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()) : undefined;
// 对话历史(供意图门解析「是/这个」等确认 + 裸主体名);只取 role+text,容错。
const asHistory = (v: unknown): { role: string; text: string }[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v
    .map((h) => (h && typeof h === "object" ? (h as Record<string, unknown>) : null))
    .filter((h): h is Record<string, unknown> => !!h && typeof h.text === "string" && !!(h.text as string).trim())
    .map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", text: (h.text as string).trim() }));
  return out.length ? out : undefined;
};

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* empty body → 400 below */ }

  const brief = asStr(body.brief) ?? "";
  if (!brief) {
    return new Response(JSON.stringify({ error: "缺少 brief(用户简报)" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 分镜是给客户审阅、编辑的脚本，必须跟随客户写入对话框的语言。
  // 成片语言由下游视频设置单独控制，不能通过请求参数反向改写分镜。
  const scriptLanguage = detectLang(brief);

  const ctx: ScreenwriterCtx = {
    subject: asStr(body.subject) ?? brief,
    appearance: asStr(body.appearance),
    sellingPoints: asStrArr(body.sellingPoints),
    assetLabels: asStrArr(body.assetLabels),
    platform: asStr(body.platform),
    durationS: Number(body.durationS) || 0, // 0 → 引擎按题材默认时长
    language: scriptLanguage,
    brief,
    presenter: asPresenter(body.presenter), // 空 → 引擎按平台/题材默认
    presenterDesc: asStr(body.presenterDesc),
  };
  const genreId = asStr(body.genreId) ?? null;
  const candidates = Number(body.candidates) || undefined;
  const pick = Number(body.pick) || undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch { /* client gone */ }
      };
      try {
        // ① 理解意图 + 规划(对标照片的 intent gate;并把整条口语简报里的「真正主体」抽干净)。
        send({ type: "progress", phase: "understanding" });
        const u = await understandVideoBrief(brief, {
          platform: ctx.platform,
          durationS: ctx.durationS,
          language: ctx.language,
          history: asHistory(body.history),
        });
        // 闲聊/提问 → 文字回答、不出分镜(与照片 /api/chat 意图门一致,0 算力)。
        if (u.intent === "chat") {
          send({ type: "chat", reply: u.reply || "" });
          return;
        }
        // 用理解结果补全 ctx:干净 subject(替换「帮我给X做个视频」整句)、真实卖点(调用方没给时)。
        if (u.subject) ctx.subject = u.subject;
        if (!ctx.sellingPoints?.length && u.keyPoints.length) ctx.sellingPoints = u.keyPoints;
        send({
          type: "plan",
          subject: ctx.subject,
          planSummary: u.planSummary,
          keyPoints: u.keyPoints,
          goal: u.videoGoal,
          audience: u.audience,
          uncertainties: u.uncertainties,
        });

        // ② 联网研究:仅当理解判定主体是「具体实物产品、易被画成刻板印象」时,真·图搜核实真实外观
        //    (复用照片生成的反幻觉 groundProductFromWeb)。失败 fail-soft,绝不卡住分镜。
        let groundingRefUrl: string | undefined;
        if (u.needsGrounding && !ctx.appearance) {
          send({ type: "progress", phase: "researching", query: u.groundingQuery });
          try {
            const g = await groundProductFromWeb(u.groundingQuery, { lang: ctx.language });
            if (g?.appearance) {
              ctx.appearance = g.appearance;
              groundingRefUrl = g.trustedUrls?.[0];
              send({ type: "grounded", ok: true, confidence: g.confidence });
            } else {
              send({ type: "grounded", ok: false });
            }
          } catch {
            send({ type: "grounded", ok: false });
          }
        }

        // ③ 编剧分镜(原有 best-of-N + 评优)
        const batch = await generateStoryboards({
          ctx,
          genreId,
          candidates,
          pick,
          onEvent: (ev: StoryboardEvent) => send({ type: "progress", ...ev }),
        });
        if (!batch.top.length) {
          send({ type: "error", error: "未能生成分镜,请调整简报后重试" });
        } else {
          // resolved:把理解/联网得到的干净 subject + 真实外观 + 参考图回传,供首帧步消费(#4)。
          send({ type: "result", batch, resolved: { subject: ctx.subject, appearance: ctx.appearance, groundingRefUrl } });
        }
      } catch (err) {
        send({ type: "error", error: safeClientMessage(err) });
      } finally {
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
