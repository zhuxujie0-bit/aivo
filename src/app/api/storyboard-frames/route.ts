// ── /api/storyboard-frames — 逐镜首帧图(多镜成片 · 第④步)SSE 路由 ─────────────────
//
// 分镜确认后,为每一镜生成一张「首帧图」,流式回传供用户审帧(下一轮再图生视频→拼接)。
// 复用 @/lib/openai-image(gpt-image-2 直连)。并行架构参照 generate-detail-page。
//
// 取材/一致性策略:
//   · 有上传产品图(productImageUrl)→ 每镜以它做 image-to-image,产品真实一致。
//   · 真人/数字人出镜 → 先出「镜1」定人,其余镜以镜1为参考锁同一人/同一产品,只换场景动作。
//   · 纯产品无上传图 → 文生图(各镜独立)。
//
// v1:不出视频、不拼接、暂不计费(测试/审帧阶段;计费在转正前补)。已在 proxy.ts 注册。

import { NextRequest } from "next/server";
import { generateImages, editImageOnce } from "@/lib/openai-image";
import { getMarket } from "@/lib/prompt-framework";
import type { PresenterMode } from "@/lib/video-genres";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

export const maxDuration = 300;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

const MAX_SHOTS = 12;
const FRAME_SIZE = "1024x1536" as const; // 9:16 竖屏视频首帧
const FRAME_QUALITY = "medium" as const; // 审帧阶段:速度优先,转正再调 high
const FRAME_TIMEOUT_MS = 120_000; // 单镜出图硬超时:OpenAI 偶发卡死时不拖垮整条流,超时即记为失败镜

// 给单镜出图套一个硬超时:超时返回 null(失败镜),而不是让整个 SSE 永远挂着。
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

interface ShotIn {
  index: number;
  scene?: string;
  camera?: string;
  firstFramePrompt?: string;
  anchorHint?: string;
}

const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function presenterNote(p: PresenterMode | undefined): string {
  switch (p) {
    case "real-host":
      return "画面里有一位真人出镜、上半身入镜、对着镜头自然的神态(像达人种草),真人皮肤有毛孔细纹不磨皮、五官自然不变形;";
    case "real-scene":
      return "画面里有一位真人在真实生活场景中自然使用/体验产品,真人真实不AI、不变形;";
    case "digital-host":
      return "画面里有一位数字人主播出镜、对镜讲解的自然神态,人物真实可信、口型自然;";
    default:
      return "";
  }
}

// 真实外观锚定句:有联网核实到的 appearance 就把它写进提示词(反幻觉)。
function appearanceNote(appearance?: string): string {
  const a = asStr(appearance);
  return a ? `该产品真实外观(务必严格遵循、不得画成品类刻板印象):${a}。` : "";
}

// 单镜首帧的图像提示词。market 决定审美(国内种草 vs 海外)。
function buildFramePrompt(shot: ShotIn, ctx: { subject: string; presenter?: PresenterMode; market: "China" | "Western"; appearance?: string }): string {
  const intent = asStr(shot.firstFramePrompt) || asStr(shot.scene) || "产品首帧";
  const aesthetic = ctx.market === "China" ? "贴近中国电商/小红书生活化审美、暖调有烟火气" : "clean Western e-commerce aesthetic";
  return (
    `${intent}。主体产品:「${ctx.subject}」,以其真实外观为准、绝不画成该品类刻板印象。` +
    `${appearanceNote(ctx.appearance)}` +
    `${presenterNote(ctx.presenter)}` +
    `9:16 竖屏视频首帧,电影级真实实拍质感、自然光影、${aesthetic};` +
    `输出必须是单一、连贯、完整的一个画面,绝不重复/拼贴/上下叠加;画面干净、无字幕无文字水印。`
  );
}

// 以镜1为参考、改场景动作锁同一人/产品的提示词。
function buildConsistentPrompt(shot: ShotIn, ctx: { subject: string; presenter?: PresenterMode; market: "China" | "Western"; appearance?: string }): string {
  const intent = asStr(shot.firstFramePrompt) || asStr(shot.scene) || "下一镜画面";
  return (
    `保持参考图中的同一人物(同一张脸、发型、衣着)与同一产品「${ctx.subject}」完全一致、不变形;` +
    `${appearanceNote(ctx.appearance)}` +
    `把场景与动作改为:${intent}。${presenterNote(ctx.presenter)}` +
    `9:16 竖屏视频首帧,电影级真实实拍质感、自然光影;单一连贯完整画面,绝不重复/拼贴;无字幕无文字。`
  );
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* 空 body → 400 */ }

  const rawShots = Array.isArray(body.shots) ? (body.shots as ShotIn[]) : [];
  const shots = rawShots.slice(0, MAX_SHOTS).map((s, i) => ({ ...s, index: typeof s.index === "number" ? s.index : i }));
  if (!shots.length) {
    return new Response(JSON.stringify({ error: "缺少 shots(分镜)" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }
  const subject = asStr(body.subject) || "产品";
  const appearance = asStr(body.appearance) || undefined; // #4:联网核实到的真实外观,注入首帧反幻觉
  const presenter = asStr(body.presenter) as PresenterMode | "";
  const productImageUrl = resolveInput(asStr(body.productImageUrl)) || "";
  const platform = asStr(body.platform);
  const ecomType = asStr(body.ecomType);
  const market: "China" | "Western" = ecomType === "domestic" ? "China" : ecomType === "international" ? "Western" : getMarket(platform || undefined);
  const ctx = { subject, appearance, presenter: (presenter || undefined) as PresenterMode | undefined, market };
  const personMode = presenter === "real-host" || presenter === "real-scene" || presenter === "digital-host";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { /* client gone */ }
      };
      // SSE 心跳:逐镜首帧(尤其真人模式先出镜1)可静默上百秒 → nginx/ESA 回源空闲超时掐断、
      // 前端 "Load failed"。每 10s 发一个 SSE 注释行(前端 reader 自动忽略)保活。
      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(`: hb\n\n`)); } catch { /* closed */ }
      }, 10000);
      const frames: (string | null)[] = new Array(shots.length).fill(null);

      // 单镜出图:有产品图→image-to-image;否则文生图。返回 url 或 null。
      const genFrame = async (shot: ShotIn, refUrl?: string): Promise<string | null> => {
        try {
          if (refUrl) {
            return await withTimeout(
              editImageOnce({ prompt: refUrl === productImageUrl ? buildFramePrompt(shot, ctx) : buildConsistentPrompt(shot, ctx), imageUrl: refUrl, size: FRAME_SIZE, quality: FRAME_QUALITY, inputFidelity: "high" }),
              FRAME_TIMEOUT_MS,
            );
          }
          return (await withTimeout(generateImages({ prompt: buildFramePrompt(shot, ctx), size: FRAME_SIZE, quality: FRAME_QUALITY, n: 1 }), FRAME_TIMEOUT_MS))?.[0] ?? null;
        } catch (e) {
          console.warn(`[storyboard-frames] 镜${shot.index + 1} 失败:`, e instanceof Error ? e.message : e);
          return null;
        }
      };

      try {
        send({ event: "start", count: shots.length });

        if (personMode) {
          // ① 先出镜1定人(有产品图就锚产品)
          const first = await genFrame(shots[0], productImageUrl || undefined);
          frames[0] = first;
          send({ event: "frame", index: 0, url: first ? proxify(first) : null });
          // ② 其余镜:有镜1→以镜1为参考锁同一人;镜1失败则各自文生图兜底
          const refForRest = first || productImageUrl || undefined;
          await Promise.all(
            shots.slice(1).map(async (shot) => {
              const url = await genFrame(shot, refForRest);
              frames[shot.index] = url;
              send({ event: "frame", index: shot.index, url: url ? proxify(url) : null });
            }),
          );
        } else {
          // 纯产品:各镜并行(有产品图就锚)
          await Promise.all(
            shots.map(async (shot) => {
              const url = await genFrame(shot, productImageUrl || undefined);
              frames[shot.index] = url;
              send({ event: "frame", index: shot.index, url: url ? proxify(url) : null });
            }),
          );
        }

        send({ event: "done", frames: frames.map((f) => (f ? proxify(f) : null)) });
      } catch (err) {
        send({ event: "error", message: safeClientMessage(err) });
      } finally {
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* 已关闭 */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
