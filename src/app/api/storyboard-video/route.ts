// ── /api/storyboard-video — 严格逐镜成片(多镜 · 第⑤+⑥步)SSE ───────────────────────
//
// 30/45/60 秒成片使用固定镜头数(6/9/12)：首帧逐张图生视频、任一镜失败即整条失败；
// 全部完成后由 ffmpeg 按固定时间轴淡化转场，并叠加一条全片统一旁白。这样不会再
// 因供应商返回时长/音轨不同而出现半成品、声音跳变或最终时长漂移。≤15 秒保留一镜直出。

import { NextRequest } from "next/server";
import { fal } from "@fal-ai/client";
import { submitArkTask, getArkTask, isArkEnabled } from "@/lib/ark-video";
import { stitchVideos } from "@/lib/video-stitch";
import type { PresenterMode } from "@/lib/video-genres";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";
import {
  assertCompleteStoryboardClips,
  buildStoryboardTimeline,
  isStoryboardTargetDuration,
} from "@/lib/storyboard-timeline";
import { synthesizeSpeech } from "@/lib/spokesperson";
import { DEFAULT_VOICE_ID, isPresetVoice } from "@/lib/tts-voices";
import { shotHasRealPerson } from "@/lib/storyboard-provider";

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
  startState?: string;
  endState?: string;
  transition?: "match-cut" | "directional-cut" | "bridge" | "dissolve";
}

const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function storyboardStitchError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (/ffmpeg|拼接/i.test(raw)) {
    return "视频片段已生成，但视频拼接服务不可用。请稍后重试；若仍失败，请联系管理员检查 FFmpeg 配置。";
  }

  return safeClientMessage(err);
}

// 单镜「图生视频」提示词:首帧已定画面,这里驱动动作并为下一镜留出承接。
function buildClipPrompt(shot: ShotIn, presenter: PresenterMode | "", narrationOnly = false): string {
  const talking = presenter === "real-host" || presenter === "digital-host";
  const cam = asStr(shot.camera) ? `运镜:${asStr(shot.camera)}。` : "";
  const d = asStr(shot.dialogue);
  const speak = !narrationOnly && d
    ? talking
      ? `出镜人对着镜头自然说话、嘴部开合、口型与台词同步:「${d}」。`
      : `旁白:「${d}」。`
    : "";
  const continuity = [
    asStr(shot.startState) ? `起始状态:${asStr(shot.startState)}。` : "",
    asStr(shot.endState) ? `结束状态:${asStr(shot.endState)}，动作与画面必须完整收束后再停留。` : "",
    shot.transition ? `与下一镜衔接:${shot.transition}，为转场预留稳定构图。` : "",
  ].join("");
  const audio = narrationOnly
    ? "全片另有一条统一旁白；本镜禁止人声、禁止说话和嘴部口播。"
    : "";
  return `${asStr(shot.scene) || "延续首帧画面的自然运动"}。${cam}${continuity}${speak}${audio}真实实拍质感、自然光影、人物与产品自然不变形,镜头克制不乱晃,无字幕无文字。`;
}

function buildNarrationScript(shots: ShotIn[]): string {
  return shots
    .map((shot) => asStr(shot.dialogue).replace(/[。！？.!?]+$/g, ""))
    .filter(Boolean)
    .join("。")
    .replace(/\s+/g, " ")
    .trim();
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: count }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
    }
  }));
}

// fal 托管 SeedDance(图生视频)——用于【首帧含写实真人】的镜:火山直连拒真人参考图,fal 不拒。
const FAL_SEEDANCE_MODEL = "bytedance/seedance-2.0/reference-to-video";
const FAL_RATIOS = new Set(["1:1", "4:3", "3:4", "16:9", "9:16", "21:9"]);
function toFalDuration(seconds: number): string {
  if (!seconds || seconds < 4 || seconds > 15) return "auto";
  return String(Math.round(seconds));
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

  const rawShots = Array.isArray(body.shots) ? (body.shots as ShotIn[]) : [];
  const shots = rawShots
    .slice(0, MAX_SHOTS)
    // The browser stores frames by array position. Keep the server contract contiguous
    // even when an old card contains stale shot indexes.
    .map((s, i) => ({ ...s, index: i }));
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
  const suppliedDurationS = Number(body.targetDurationS);
  // Cards created before the fixed-timeline rollout did not persist a duration.
  // Their shot count is unambiguous, so keep them usable without weakening the
  // new 30/45/60 contract.
  const inferredDurationS = ({ 6: 30, 9: 45, 12: 60 } as Record<number, number>)[shots.length];
  const requestedDurationS = isStoryboardTargetDuration(suppliedDurationS)
    ? suppliedDurationS
    : (!Number.isFinite(suppliedDurationS) || suppliedDurationS <= 0 ? inferredDurationS : suppliedDurationS);
  const requestedVoiceId = asStr(body.voiceId);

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
        // ── ≤15s:一次 SeedDance 直出整条(单次最长15s),不逐镜、不拼接 ──────────────
        const totalDur = shots.reduce((a, s) => a + (s.durationS || 4), 0);
        const storyboardPlan = isStoryboardTargetDuration(requestedDurationS)
          ? buildStoryboardTimeline(requestedDurationS, shots.length)
          : null;
        if (!storyboardPlan && totalDur <= SINGLE_CALL_MAX_S) {
          const first = shots[0];
          const refImg = resolveInput(asStr(first.frameUrl)) || productImageUrl; // 参考图:首帧 ▸ 上传图 ▸ 无(文生视频)
          // 有真人参考图→fal(火山拒真人图);产品参考图→火山;无参考图(文生)→火山优先(允许真人prompt)、否则fal。
          const useFal = refImg ? shotHasRealPerson(first, presenter) : !arkOn;
          const provider: "fal" | "ark" = useFal ? "fal" : "ark";
          send({ event: "single", durationS: totalDur, mode: refImg ? "i2v" : "t2v" });
          try {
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
                  const s = (await fal.queue.status(FAL_SEEDANCE_MODEL, { requestId: id, logs: false })) as { status: string; error?: string };
                  if (s.status === "COMPLETED") {
                    const result = (await fal.queue.result(FAL_SEEDANCE_MODEL, { requestId: id })) as { data: { video?: { url: string }; videos?: Array<{ url: string }> } };
                    url = result?.data?.video?.url || result?.data?.videos?.[0]?.url || null;
                    break;
                  }
                  if (s.status === "FAILED") { err = s.error || "生成失败"; break; }
                }
              } catch { /* 瞬时错误,下轮再查 */ }
            }
            if (url) send({ event: "done", videoUrl: proxify(url), clips: 1, total: 1, single: true });
            else send({ event: "error", message: safeClientMessage(err || "直出超时未完成") });
          } catch (e) {
            send({ event: "error", message: safeClientMessage(e) });
          }
          return; // 直出完成,不走逐镜+拼接
        }

        // ── 30/45/60s:逐镜出片 + 严格转场合成(必须有全部首帧)─────────────────────
        if (!storyboardPlan) {
          send({ event: "error", message: "多镜成片仅支持 30、45 或 60 秒，请重新生成分镜" });
          return;
        }
        const missingFrames = shots
          .map((shot, index) => (asStr(shot.frameUrl) ? -1 : index + 1))
          .filter((index) => index > 0);
        if (missingFrames.length) {
          send({ event: "error", message: `第 ${missingFrames.join("、")} 镜首帧未完成，不能开始出片` });
          return;
        }
        send({ event: "start", count: storyboardPlan.shotCount, targetDurationS: storyboardPlan.targetDurationS });

        // A long film must have one narrator. We generate it once and strip every
        // provider clip's audio before stitching, so voices never switch at cuts.
        const narrationScript = buildNarrationScript(shots);
        let narrationUrl = "";
        if (narrationScript) {
          if (!falOn) {
            send({ event: "error", message: "统一旁白需要配置 FAL_KEY" });
            return;
          }
          send({ event: "narration", status: "preparing" });
          const voiceId = requestedVoiceId && isPresetVoice(requestedVoiceId)
            ? requestedVoiceId
            : DEFAULT_VOICE_ID;
          const narration = await synthesizeSpeech(narrationScript, voiceId);
          narrationUrl = narration.audioUrl;
          send({ event: "narration", status: "ready" });
        } else {
          send({ event: "narration", status: "silent" });
        }

        // ① 逐镜提交:含写实真人的镜 → fal(火山拒真人参考图);纯产品/空镜 → 火山。
        // Provider audio stays disabled. The one narration track above is muxed later.
        type Task = { provider: "fal" | "ark"; index: number; shot: ShotIn; attempt: number };
        const tasks = new Map<string, Task>();
        const clips: (string | null)[] = new Array(shots.length).fill(null);
        const failedShots = new Map<number, string>();
        const submitShot = async (shot: ShotIn, attempt: number) => {
          const useFal = shotHasRealPerson(shot, presenter);
          const provider: "fal" | "ark" = useFal ? "fal" : "ark";
          if (useFal && !falOn) throw new Error("真人镜需 fal(FAL_KEY 未配置)");
          if (!useFal && !arkOn) throw new Error("产品镜需火山(ARK_API_KEY/ARK_VIDEO_ENABLED 未配置)");
          let id: string;
          if (useFal) {
            const sub = (await fal.queue.submit(FAL_SEEDANCE_MODEL, {
              input: {
                prompt: buildClipPrompt(shot, presenter, true),
                image_urls: [resolveInput(asStr(shot.frameUrl))],
                duration: toFalDuration(storyboardPlan.providerDurationS),
                resolution,
                aspect_ratio: FAL_RATIOS.has(ratio) ? ratio : "9:16",
                generate_audio: false,
              },
            })) as { request_id: string };
            id = sub.request_id;
          } else {
            id = await submitArkTask({
              prompt: buildClipPrompt(shot, presenter, true),
              images: [resolveInput(asStr(shot.frameUrl))],
              duration: storyboardPlan.providerDurationS,
              ratio,
              resolution,
              generateAudio: false,
            });
          }
          tasks.set(id, { provider, index: shot.index, shot, attempt });
          send({ event: "clip", index: shot.index, status: "submitted", attempt: attempt + 1 });
          return id;
        };
        await runWithConcurrency(shots, 3, async (shot) => {
          for (let attempt = 0; attempt < 2; attempt += 1) {
            try {
              await submitShot(shot, attempt);
              return;
            } catch (e) {
              if (attempt === 0) {
                send({ event: "clip", index: shot.index, status: "retrying", message: "提交失败，正在自动重试" });
                await sleep(1_200);
              } else {
                const message = safeClientMessage(e);
                failedShots.set(shot.index, message);
                send({ event: "clip", index: shot.index, status: "failed", message });
              }
            }
          }
        });

        if (failedShots.size) {
          const failed = [...failedShots.keys()].map((index) => index + 1).join("、");
          send({ event: "error", message: `第 ${failed} 镜提交失败，整条视频未导出`, failedIndexes: [...failedShots.keys()] });
          return;
        }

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
            if (done) {
              clips[task.index] = url;
              pending.delete(id);
              send({ event: "clip", index: task.index, status: "done", url: url ? proxify(url) : null });
            } else if (failed) {
              pending.delete(id);
              // A provider can accept a task and later reject it transiently. Retry
              // that one shot once, but never replace it with a partial export.
              if (task.attempt === 0) {
                try {
                  send({ event: "clip", index: task.index, status: "retrying", message: "出片失败，正在自动重试" });
                  await sleep(1_200);
                  const retryId = await submitShot(task.shot, 1);
                  pending.add(retryId);
                } catch (retryErr) {
                  const message = safeClientMessage(retryErr);
                  failedShots.set(task.index, message);
                  send({ event: "clip", index: task.index, status: "failed", message });
                }
              } else {
                failedShots.set(task.index, safeClientMessage(errMsg));
                send({ event: "clip", index: task.index, status: "failed", message: safeClientMessage(errMsg) });
              }
            }
          }
        }

        for (const id of pending) {
          const task = tasks.get(id);
          if (task) failedShots.set(task.index, "轮询超时");
        }
        if (failedShots.size) {
          const failed = [...failedShots.keys()].sort((a, b) => a - b).map((index) => index + 1).join("、");
          send({ event: "error", message: `第 ${failed} 镜生成失败或超时，整条视频未导出`, failedIndexes: [...failedShots.keys()] });
          return;
        }

        // ③ 全部完成才允许合成。stitchVideos 再次校验片段数量、时长、转场和 ffmpeg 退出码。
        assertCompleteStoryboardClips(clips, storyboardPlan.shotCount);
        send({ event: "stitching", clips: clips.length, targetDurationS: storyboardPlan.targetDurationS });
        try {
          const final = await stitchVideos(clips, {
            targetDurationSec: storyboardPlan.targetDurationS,
            transitionSec: storyboardPlan.transitionSec,
            muteSourceAudio: true,
            narrationUrl: narrationUrl || undefined,
          });
          send({ event: "done", videoUrl: proxify(final), clips: clips.length, total: storyboardPlan.shotCount, durationS: storyboardPlan.targetDurationS });
        } catch (err) {
          send({ event: "error", stage: "stitching", retryable: true, message: storyboardStitchError(err) });
        }
      } catch (err) {
        send({ event: "error", message: safeClientMessage(err) });
      } finally {
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
