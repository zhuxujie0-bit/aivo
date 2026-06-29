// ── /api/video-storyboard — AI 编剧分镜(best-of-N + 评优)SSE 路由 ───────────────
//
// 视频生成「确认需求 → 编剧分镜」这一步的后端。接收用户简报,调 generateStoryboards()
// 跑题材分流 + best-of-N 候选 + 评优,把进度(编剧中/评优中)和最终 top-K 分镜以 SSE 流式
// 推给前端。纯 LLM 调用,不出图、不出视频、不扣算力(和旧的 expand-prompt 准备步一样免费)。
//
// 已在 src/proxy.ts 的 PROTECTED_PREFIXES 注册(需登录 szyqai_auth)。

import { NextRequest } from "next/server";
import { generateStoryboards, type StoryboardEvent } from "@/lib/video-storyboard";
import type { ScreenwriterCtx, PresenterMode } from "@/lib/video-genres";
import { safeClientMessage } from "@/lib/client-error";

const PRESENTER_MODES: PresenterMode[] = ["product", "real-host", "real-scene", "digital-host"];
const asPresenter = (v: unknown): PresenterMode | undefined =>
  typeof v === "string" && (PRESENTER_MODES as string[]).includes(v) ? (v as PresenterMode) : undefined;

export const maxDuration = 120;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

const asStr = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const asStrArr = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()) : undefined;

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

  const ctx: ScreenwriterCtx = {
    subject: asStr(body.subject) ?? brief,
    appearance: asStr(body.appearance),
    sellingPoints: asStrArr(body.sellingPoints),
    assetLabels: asStrArr(body.assetLabels),
    platform: asStr(body.platform),
    durationS: Number(body.durationS) || 0, // 0 → 引擎按题材默认时长
    language: asStr(body.language) ?? "中文",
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
          send({ type: "result", batch });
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
