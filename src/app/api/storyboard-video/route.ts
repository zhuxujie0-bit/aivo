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
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";
import { publicBaseUrlFromHeaders, toPublicUrl } from "@/lib/public-url";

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
const shortUrl = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname.slice(0, 24)}${u.pathname.length > 24 ? "..." : ""}`;
  } catch {
    return url.slice(0, 48);
  }
};

function storyboardStitchError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (/ffmpeg|拼接/i.test(raw)) {
    return "视频片段已生成，但视频拼接服务不可用。请稍后重试；若仍失败，请联系管理员检查 FFmpeg 配置。";
  }

  return safeClientMessage(err);
}

type FalClipPoll =
  | { status: "IN_PROGRESS" }
  | { status: "COMPLETED"; url: string }
  | { status: "FAILED"; error: string };

async function pollFalClip(model: string, requestId: string): Promise<FalClipPoll> {
  const s = (await fal.queue.status(model, { requestId, logs: false })) as { status: string; error?: string };
  if (s.status === "FAILED") return { status: "FAILED", error: s.error || "生成失败" };
  if (s.status !== "COMPLETED") return { status: "IN_PROGRESS" };

  try {
    const result = (await fal.queue.result(model, { requestId })) as { data: { video?: { url: string }; videos?: Array<{ url: string }> } };
    const url = result?.data?.video?.url || result?.data?.videos?.[0]?.url || "";
    return url ? { status: "COMPLETED", url } : { status: "FAILED", error: "完成但无视频 url" };
  } catch (e) {
    return { status: "FAILED", error: e instanceof Error ? e.message : String(e) };
  }
}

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

// 单次直出整条(≤15s)用的提示词:把各镜串成一条流畅推进的短片(SeedDance 单次一镜到底覆盖全弧)。
function buildSingleClipPrompt(shots: ShotIn[], presenter: PresenterMode | ""): string {
  const talking = presenter === "real-host" || presenter === "digital-host";
  const total = shots.reduce((a, s) => a + (s.durationS || 4), 0);
  const beats = shots.map((s, i) => {
    const d = asStr(s.dialogue);
    const speak = d ? (talking ? `(口播:「${d}」)` : `(旁白:「${d}」)`) : "";
    const cam = asStr(s.camera) ? `[${asStr(s.camera)}]` : "";
    return `${i + 1}.${cam}${asStr(s.scene)}${speak}`;
  }).join(" ");
  return `一条约${total}秒的竖屏短视频,一镜流畅推进、节奏自然,依次呈现:${beats}。真实实拍质感、自然光影,人物与产品自然不变形,镜头克制不乱晃,无字幕无文字。`;
}
// SeedDance 单次最长时长——总时长 ≤ 此值则一次直出、不拼接。
const SINGLE_CALL_MAX_S = 15;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* 空 body → 400 */ }

  const publicBaseUrl = publicBaseUrlFromHeaders(req.headers, req.url);
  const rawShots = Array.isArray(body.shots) ? (body.shots as ShotIn[]) : [];
  const shots = rawShots
    .slice(0, MAX_SHOTS)
    .map((s, i) => ({ ...s, index: typeof s.index === "number" ? s.index : i, frameUrl: toPublicUrl(s.frameUrl, publicBaseUrl) }));
  if (!shots.length) {
    return new Response(JSON.stringify({ error: "没有分镜" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }
  // ≤15s 单次直出可【免逐镜首帧】:有上传产品/人物图就当参考锚定,没有就纯文生视频。
  // (>15s 多镜拼接仍需逐镜首帧——见下方分支的兜底。)
  const productImageUrl = resolveInput(asStr(body.productImageUrl));
  const arkOn = isArkEnabled();
  const falOn = !!process.env.FAL_KEY;
  if (!arkOn && !falOn) {
    return new Response(JSON.stringify({ error: "视频生成服务暂时不可用,请稍后重试。(错误码 E500)" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }

  const presenter = asStr(body.presenter) as PresenterMode | "";
  const ratio = asStr(body.ratio) || "9:16";
  const resolution = asStr(body.resolution) || "720p";
  const requestId = Math.random().toString(36).slice(2, 9);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { /* client gone */ }
      };
      // SSE 心跳:图生视频要静默轮询数分钟,这期间不发数据 → nginx/ESA 回源空闲超时会掐断连接、
      // 前端报 "Load failed"。每 10s 发一个 SSE 注释行(':' 开头,前端 reader 自动忽略)保活。
      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(`: hb\n\n`)); } catch { /* closed */ }
      }, 10000);
      try {
        console.info(`[storyboard-video:${requestId}] start shots=${shots.length} ratio=${ratio} resolution=${resolution}`);
        // ── ≤15s:一次 SeedDance 直出整条(单次最长15s),不逐镜、不拼接 ──────────────
        const totalDur = shots.reduce((a, s) => a + (s.durationS || 4), 0);
        if (totalDur <= SINGLE_CALL_MAX_S) {
          const first = shots[0];
          const refImg = resolveInput(asStr(first.frameUrl)) || productImageUrl; // 参考图:首帧 ▸ 上传图 ▸ 无(文生视频)
          // 有真人参考图→fal(火山拒真人图);产品参考图→火山;无参考图(文生)→火山优先(允许真人prompt)、否则fal。
          const useFal = refImg ? shotHasRealPerson(first, presenter) : !arkOn;
          const provider: "fal" | "ark" = useFal ? "fal" : "ark";
          send({ event: "single", durationS: totalDur, mode: refImg ? "i2v" : "t2v" });
          try {
            console.info(`[storyboard-video:${requestId}] single provider=${provider} duration=${totalDur} ref=${refImg ? shortUrl(refImg) : "none"}`);
            if (useFal && !falOn) throw new Error("需 fal(FAL_KEY 未配置)");
            if (!useFal && !arkOn) throw new Error("需火山(ARK_API_KEY/ARK_VIDEO_ENABLED 未配置)");
            const prompt = buildSingleClipPrompt(shots, presenter);
            let id: string;
            if (useFal) {
              const sub = (await fal.queue.submit(FAL_SEEDANCE_MODEL, {
                input: {
                  prompt,
                  ...(refImg ? { image_urls: [refImg] } : {}), // 无参考图 = 文生视频
                  duration: toFalDuration(totalDur),
                  resolution,
                  aspect_ratio: FAL_RATIOS.has(ratio) ? ratio : "9:16",
                  generate_audio: true,
                },
              })) as { request_id: string };
              id = sub.request_id;
            } else {
              id = await submitArkTask({ prompt, images: refImg ? [refImg] : [], duration: totalDur, ratio, resolution, generateAudio: true });
            }
            // 单任务轮询
            const t0s = Date.now();
            let url: string | null = null, err = "";
            while (Date.now() - t0s < POLL_CAP_MS) {
              await sleep(POLL_INTERVAL_MS);
              try {
                if (provider === "ark") {
                  const r = await getArkTask(id);
                  if (r.status === "COMPLETED") { url = r.videoUrl ?? null; break; }
                  if (r.status === "FAILED") { err = r.error || "生成失败"; break; }
                } else {
                  const r = await pollFalClip(FAL_SEEDANCE_MODEL, id);
                  if (r.status === "COMPLETED") { url = r.url; break; }
                  if (r.status === "FAILED") { err = r.error; break; }
                }
              } catch { /* 瞬时错误,下轮再查 */ }
            }
            if (!url && provider === "fal" && arkOn && refImg) {
              console.warn(`[storyboard-video:${requestId}] single fal failed, fallback to ark:`, err || "生成失败");
              send({ event: "clip", index: 0, status: "submitted" });
              id = await submitArkTask({ prompt, images: [refImg], duration: totalDur, ratio, resolution, generateAudio: true });
              err = "";
              const t1s = Date.now();
              while (Date.now() - t1s < POLL_CAP_MS) {
                await sleep(POLL_INTERVAL_MS);
                try {
                  const r = await getArkTask(id);
                  if (r.status === "COMPLETED") { url = r.videoUrl ?? null; break; }
                  if (r.status === "FAILED") { err = r.error || "生成失败"; break; }
                } catch { /* 瞬时错误,下轮再查 */ }
              }
            }
            if (url) {
              console.info(`[storyboard-video:${requestId}] single done url=${shortUrl(url)}`);
              send({ event: "done", videoUrl: proxify(url), clips: 1, total: 1, single: true });
            } else {
              console.error(`[storyboard-video:${requestId}] single failed:`, err || "直出超时未完成");
              send({ event: "error", message: safeClientMessage(err || "直出超时未完成") });
            }
          } catch (e) {
            console.error(`[storyboard-video:${requestId}] single error:`, e instanceof Error ? e.message : String(e));
            send({ event: "error", message: safeClientMessage(e) });
          }
          return; // 直出完成,不走逐镜+拼接
        }

        // ── >15s:逐镜出片 + 拼接(必须有逐镜首帧)──────────────────────────────────
        const framed = shots.filter((s) => asStr(s.frameUrl));
        if (!framed.length) {
          console.error(`[storyboard-video:${requestId}] no framed shots for multi-shot`);
          send({ event: "error", message: "多镜成片(>15s)需先逐镜出首帧" });
          return;
        }
        console.info(`[storyboard-video:${requestId}] multi framed=${framed.length}/${shots.length}`);
        send({ event: "start", count: framed.length });

        // ① 逐镜提交:含写实真人的镜 → fal(火山拒真人参考图);纯产品/空镜 → 火山。
        type Task = { provider: "fal" | "ark"; index: number; shot: ShotIn };
        const tasks = new Map<string, Task>();
        const clips: (string | null)[] = new Array(shots.length).fill(null);
        const submitArkClip = (shot: ShotIn) => submitArkTask({
          prompt: buildClipPrompt(shot, presenter),
          images: [resolveInput(asStr(shot.frameUrl))],
          duration: shot.durationS,
          ratio,
          resolution,
          generateAudio: true,
        });
        await Promise.all(
          framed.map(async (shot) => {
            const useFal = shotHasRealPerson(shot, presenter);
            const provider: "fal" | "ark" = useFal ? "fal" : "ark";
            try {
              console.info(`[storyboard-video:${requestId}] submit shot=${shot.index + 1} provider=${provider} frame=${shortUrl(resolveInput(asStr(shot.frameUrl)))}`);
              if (useFal && !falOn) throw new Error("真人镜需 fal(FAL_KEY 未配置)");
              if (!useFal && !arkOn) throw new Error("产品镜需火山(ARK_API_KEY/ARK_VIDEO_ENABLED 未配置)");
              let id: string;
              if (useFal) {
                const sub = (await fal.queue.submit(FAL_SEEDANCE_MODEL, {
                  input: {
                    prompt: buildClipPrompt(shot, presenter),
                    image_urls: [resolveInput(asStr(shot.frameUrl))],
                    duration: toFalDuration(shot.durationS ?? 0),
                    resolution,
                    aspect_ratio: FAL_RATIOS.has(ratio) ? ratio : "9:16",
                    generate_audio: true,
                  },
                })) as { request_id: string };
                id = sub.request_id;
              } else {
                id = await submitArkClip(shot);
              }
              tasks.set(id, { provider, index: shot.index, shot });
              console.info(`[storyboard-video:${requestId}] submitted shot=${shot.index + 1} provider=${provider} task=${id}`);
              send({ event: "clip", index: shot.index, status: "submitted" });
            } catch (e) {
              console.error(`[storyboard-video:${requestId}] submit failed shot=${shot.index + 1}:`, safeClientMessage(e));
              send({ event: "clip", index: shot.index, status: "failed", message: safeClientMessage(e) });
            }
          }),
        );
        console.info(`[storyboard-video:${requestId}] submitted tasks=${tasks.size}/${framed.length}`);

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
                const r = await pollFalClip(FAL_SEEDANCE_MODEL, id);
                if (r.status === "COMPLETED") { done = true; url = r.url; }
                else if (r.status === "FAILED") { failed = true; errMsg = r.error; }
              }
            } catch (e) {
              console.warn(`[storyboard-video:${requestId}] poll error provider=${task.provider} task=${id}:`, e instanceof Error ? e.message : String(e));
              continue; /* 瞬时错误,下轮再查 */
            }
            if (done) {
              clips[task.index] = url;
              pending.delete(id);
              console.info(`[storyboard-video:${requestId}] done shot=${task.index + 1}`);
              send({ event: "clip", index: task.index, status: "done", url: url ? proxify(url) : null });
            }
            else if (failed) {
              pending.delete(id);
              if (task.provider === "fal" && arkOn) {
                try {
                  const fallbackId = await submitArkClip(task.shot);
                  tasks.set(fallbackId, { provider: "ark", index: task.index, shot: task.shot });
                  pending.add(fallbackId);
                  console.warn(`[storyboard-video:${requestId}] fal failed shot=${task.index + 1}, fallback to ark task=${fallbackId}:`, errMsg);
                  send({ event: "clip", index: task.index, status: "submitted" });
                  continue;
                } catch (e) {
                  errMsg = `${errMsg || "fal 生成失败"}; Ark fallback failed: ${safeClientMessage(e)}`;
                }
              }
              console.error(`[storyboard-video:${requestId}] failed shot=${task.index + 1}:`, errMsg);
              send({ event: "clip", index: task.index, status: "failed", message: safeClientMessage(errMsg) });
            }
          }
        }
        if (pending.size) console.error(`[storyboard-video:${requestId}] poll timeout pending=${pending.size}`);

        // ③ 拼接(保序、跳过失败镜)
        const ordered = clips.filter((u): u is string => !!u);
        if (ordered.length === 0) {
          console.error(`[storyboard-video:${requestId}] no clips succeeded`);
          send({ event: "error", message: "所有镜头片段都没生成成功" });
        } else {
          console.info(`[storyboard-video:${requestId}] stitching clips=${ordered.length}/${shots.length}`);
          send({ event: "stitching", clips: ordered.length });
          try {
            const final = await stitchVideos(ordered);
            console.info(`[storyboard-video:${requestId}] done final=${shortUrl(final)}`);
            send({ event: "done", videoUrl: proxify(final), clips: ordered.length, total: shots.length });
          } catch (err) {
            console.error(
              `[storyboard-video:${requestId}] stitching failed:`,
              err instanceof Error ? err.message : String(err),
            );
            send({ event: "error", stage: "stitching", retryable: true, message: storyboardStitchError(err) });
          }
        }
      } catch (err) {
        console.error(`[storyboard-video:${requestId}] error:`, err instanceof Error ? err.message : String(err));
        send({ event: "error", message: safeClientMessage(err) });
      } finally {
        console.info(`[storyboard-video:${requestId}] close`);
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
