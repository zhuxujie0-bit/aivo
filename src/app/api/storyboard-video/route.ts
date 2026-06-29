// ── /api/storyboard-video — 逐镜图生视频 + 硬切拼接(多镜成片 · 第⑤+⑥步)SSE ──────────
//
// 拿④的逐镜首帧,逐张喂火山 seedance(image-to-video,首帧当参考帧 + 该镜提示词/台词 +
// generate_audio 出口播声)→ N 段;轮询完成后 ffmpeg 硬切拼成一条成片(各段自带音轨)。
// v1:不加统一 BGM、不加过渡、暂不计费。已在 proxy.ts 注册。prod 在 ECS,无 60s 函数上限。

import { NextRequest } from "next/server";
import { fal } from "@fal-ai/client";
import { submitArkTask, getArkTask, isArkEnabled } from "@/lib/ark-video";
import { stitchVideos } from "@/lib/video-stitch";
import type { PresenterMode } from "@/lib/video-genres";

fal.config({ credentials: process.env.FAL_KEY });

export const maxDuration = 600;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

const MAX_SHOTS = 12;
const POLL_INTERVAL_MS = 8_000;
const POLL_CAP_MS = 8 * 60_000; // 全部片段轮询总上限

interface ShotIn {
  index: number;
  frameUrl?: string;
  scene?: string;
  camera?: string;
  dialogue?: string;
  durationS?: number;
}

const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// 单镜「图生视频」提示词:首帧已定画面,这里驱动运动 + 口播。
function buildClipPrompt(shot: ShotIn, presenter: PresenterMode | ""): string {
  const talking = presenter === "real-host" || presenter === "digital-host";
  const cam = asStr(shot.camera) ? `运镜:${asStr(shot.camera)}。` : "";
  const d = asStr(shot.dialogue);
  const speak = d
    ? talking
      ? `出镜人对着镜头自然说话、嘴部开合、口型与台词同步:「${d}」。`
      : `旁白:「${d}」。`
    : "";
  return `${asStr(shot.scene) || "延续首帧画面的自然运动"}。${cam}${speak}真实实拍质感、自然光影、人物与产品自然不变形,镜头克制不乱晃,无字幕无文字。`;
}

// fal 托管 SeedDance(图生视频)——用于【首帧含写实真人】的镜:火山直连拒真人参考图,fal 不拒。
const FAL_SEEDANCE_MODEL = "bytedance/seedance-2.0/reference-to-video";
const FAL_RATIOS = new Set(["1:1", "4:3", "3:4", "16:9", "9:16", "21:9"]);
function toFalDuration(seconds: number): string {
  if (!seconds || seconds < 4 || seconds > 15) return "auto";
  return String(Math.round(seconds));
}

// 这一镜首帧是否含【写实真人】→ 含真人走 fal、纯产品/空镜走火山。
// 用元数据启发式(无需 vision、prod 可用):出镜方式 + 台词 + 场景关键词。
// 数字人:host 镜(有口播台词)=有人;space 空镜(无台词)=产品。真人带货:默认有人,明确纯产品/空镜镜才算无人。
function shotHasRealPerson(shot: ShotIn, presenter: PresenterMode | ""): boolean {
  if (presenter === "product" || presenter === "") return false; // 纯产品模式 → 火山
  const text = `${asStr(shot.scene)} ${asStr(shot.camera)}`;
  const personWords = /真人|主播|出镜|手持|对镜|上脸|上手|半身|怼脸|口播|人物|模特|宾客|host/i;
  const productOnly = /空镜|纯产品|产品特写|摆盘|平铺|包装特写|静物|b-?roll|space/i;
  const hasDialogue = !!asStr(shot.dialogue);
  if (presenter === "digital-host") return hasDialogue || personWords.test(text); // 数字人:口播镜=人,空镜=产品
  // real-host / real-scene:默认有人;仅当无台词 + 明确纯产品/空镜词 + 无真人词,才判为无人。
  if (!hasDialogue && productOnly.test(text) && !personWords.test(text)) return false;
  return true;
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* 空 body → 400 */ }

  const rawShots = Array.isArray(body.shots) ? (body.shots as ShotIn[]) : [];
  const shots = rawShots
    .slice(0, MAX_SHOTS)
    .map((s, i) => ({ ...s, index: typeof s.index === "number" ? s.index : i }))
    .filter((s) => asStr(s.frameUrl)); // 只给有首帧的镜出片
  if (!shots.length) {
    return new Response(JSON.stringify({ error: "没有可用首帧(先逐镜出首帧)" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }
  const arkOn = isArkEnabled();
  const falOn = !!process.env.FAL_KEY;
  if (!arkOn && !falOn) {
    return new Response(JSON.stringify({ error: "视频提供方未配置(火山 ARK 或 fal 至少需一个)" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }

  const presenter = asStr(body.presenter) as PresenterMode | "";
  const ratio = asStr(body.ratio) || "9:16";
  const resolution = asStr(body.resolution) || "720p";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { /* client gone */ }
      };
      try {
        send({ event: "start", count: shots.length });

        // ① 逐镜提交:含写实真人的镜 → fal(火山拒真人参考图);纯产品/空镜 → 火山。
        type Task = { provider: "fal" | "ark"; index: number };
        const tasks = new Map<string, Task>();
        const clips: (string | null)[] = new Array(shots.length).fill(null);
        await Promise.all(
          shots.map(async (shot) => {
            const useFal = shotHasRealPerson(shot, presenter);
            const provider: "fal" | "ark" = useFal ? "fal" : "ark";
            try {
              if (useFal && !falOn) throw new Error("真人镜需 fal(FAL_KEY 未配置)");
              if (!useFal && !arkOn) throw new Error("产品镜需火山(ARK_API_KEY/ARK_VIDEO_ENABLED 未配置)");
              let id: string;
              if (useFal) {
                const sub = (await fal.queue.submit(FAL_SEEDANCE_MODEL, {
                  input: {
                    prompt: buildClipPrompt(shot, presenter),
                    image_urls: [asStr(shot.frameUrl)],
                    duration: toFalDuration(shot.durationS ?? 0),
                    resolution,
                    aspect_ratio: FAL_RATIOS.has(ratio) ? ratio : "9:16",
                    generate_audio: true,
                  },
                })) as { request_id: string };
                id = sub.request_id;
              } else {
                id = await submitArkTask({
                  prompt: buildClipPrompt(shot, presenter),
                  images: [asStr(shot.frameUrl)],
                  duration: shot.durationS,
                  ratio,
                  resolution,
                  generateAudio: true,
                });
              }
              tasks.set(id, { provider, index: shot.index });
              send({ event: "clip", index: shot.index, status: "submitted", provider });
            } catch (e) {
              send({ event: "clip", index: shot.index, status: "failed", provider, message: e instanceof Error ? e.message : String(e) });
            }
          }),
        );

        // ② 轮询(火山 / fal 各自查)直到全部完成/失败或超时
        const t0 = Date.now();
        const pending = new Set(tasks.keys());
        while (pending.size > 0 && Date.now() - t0 < POLL_CAP_MS) {
          await sleep(POLL_INTERVAL_MS);
          for (const id of [...pending]) {
            const task = tasks.get(id)!;
            let done = false, failed = false, url: string | null = null, errMsg = "";
            try {
              if (task.provider === "ark") {
                const r = await getArkTask(id);
                if (r.status === "COMPLETED") { done = true; url = r.videoUrl ?? null; }
                else if (r.status === "FAILED") { failed = true; errMsg = r.error || "生成失败"; }
              } else {
                const s = (await fal.queue.status(FAL_SEEDANCE_MODEL, { requestId: id, logs: false })) as { status: string; error?: string };
                if (s.status === "COMPLETED") {
                  const result = (await fal.queue.result(FAL_SEEDANCE_MODEL, { requestId: id })) as { data: { video?: { url: string }; videos?: Array<{ url: string }> } };
                  url = result?.data?.video?.url || result?.data?.videos?.[0]?.url || null;
                  if (url) done = true; else { failed = true; errMsg = "完成但无视频 url"; }
                } else if (s.status === "FAILED") { failed = true; errMsg = s.error || "生成失败"; }
              }
            } catch { continue; /* 瞬时错误,下轮再查 */ }
            if (done) { clips[task.index] = url; pending.delete(id); send({ event: "clip", index: task.index, status: "done", url }); }
            else if (failed) { pending.delete(id); send({ event: "clip", index: task.index, status: "failed", message: errMsg }); }
          }
        }

        // ③ 拼接(保序、跳过失败镜)
        const ordered = clips.filter((u): u is string => !!u);
        if (ordered.length === 0) {
          send({ event: "error", message: "所有镜头片段都没生成成功" });
        } else {
          send({ event: "stitching", clips: ordered.length });
          const final = await stitchVideos(ordered);
          send({ event: "done", videoUrl: final, clips: ordered.length, total: shots.length });
        }
      } catch (err) {
        send({ event: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
