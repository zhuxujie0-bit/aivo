// ── /api/storyboard-video — 逐镜图生视频 + 硬切拼接(多镜成片 · 第⑤+⑥步)SSE ──────────
//
// 拿④的逐镜首帧,逐张喂火山 seedance(image-to-video,首帧当参考帧 + 该镜提示词/台词 +
// generate_audio 出口播声)→ N 段;轮询完成后 ffmpeg 硬切拼成一条成片(各段自带音轨)。
// v1:不加统一 BGM、不加过渡、暂不计费。已在 proxy.ts 注册。prod 在 ECS,无 60s 函数上限。

import { NextRequest } from "next/server";
import { submitArkTask, getArkTask, isArkEnabled } from "@/lib/ark-video";
import { stitchVideos } from "@/lib/video-stitch";
import type { PresenterMode } from "@/lib/video-genres";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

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
  if (!isArkEnabled()) {
    return new Response(JSON.stringify({ error: "视频生成服务暂时不可用,请稍后重试。(错误码 E500)" }), { status: 400, headers: { "Content-Type": "application/json" } });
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

        // ① 逐镜提交 image-to-video
        const idToIndex = new Map<string, number>();
        const clips: (string | null)[] = new Array(shots.length).fill(null);
        await Promise.all(
          shots.map(async (shot) => {
            try {
              const id = await submitArkTask({
                prompt: buildClipPrompt(shot, presenter),
                images: [resolveInput(asStr(shot.frameUrl))],
                duration: shot.durationS,
                ratio,
                resolution,
                generateAudio: true,
              });
              idToIndex.set(id, shot.index);
              send({ event: "clip", index: shot.index, status: "submitted" });
            } catch (e) {
              send({ event: "clip", index: shot.index, status: "failed", message: safeClientMessage(e) });
            }
          }),
        );

        // ② 轮询直到全部完成/失败或超时
        const t0 = Date.now();
        const pending = new Set(idToIndex.keys());
        while (pending.size > 0 && Date.now() - t0 < POLL_CAP_MS) {
          await sleep(POLL_INTERVAL_MS);
          for (const id of [...pending]) {
            let r;
            try { r = await getArkTask(id); } catch { continue; }
            const idx = idToIndex.get(id)!;
            if (r.status === "COMPLETED") {
              clips[idx] = r.videoUrl ?? null;
              pending.delete(id);
              send({ event: "clip", index: idx, status: "done", url: r.videoUrl ? proxify(r.videoUrl) : null });
            } else if (r.status === "FAILED") {
              pending.delete(id);
              send({ event: "clip", index: idx, status: "failed", message: safeClientMessage(r.error || "生成失败") });
            }
          }
        }

        // ③ 拼接(保序、跳过失败镜)
        const ordered = clips.filter((u): u is string => !!u);
        if (ordered.length === 0) {
          send({ event: "error", message: "所有镜头片段都没生成成功" });
        } else {
          send({ event: "stitching", clips: ordered.length });
          const final = await stitchVideos(ordered);
          send({ event: "done", videoUrl: proxify(final), clips: ordered.length, total: shots.length });
        }
      } catch (err) {
        send({ event: "error", message: safeClientMessage(err) });
      } finally {
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
