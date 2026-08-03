// GET /api/heygen/clip-status?id=<ai_clipping_id> — poll an AI Clipping job.
//
// Returns the job's normalized { status, progress, clips } — the wizard renders
// rich per-clip data straight from this live response. Server-side persistence is
// just the safety net so a result is not lost if the user leaves the page.
//
// Persistence model: the submit route (/api/heygen/clip) created ONE job-tracking
// pending row (request_id = the ai_clipping_id, carrying cost + charge_ref). We
// resolve it here by findByRequestId(jobId) and:
//   · completed  → markDone(jobRow, [completed clip urls], { highest-virality thumb })
//                  → ONE "clip pack" row in 我的资产 (v1 trade-off vs one-row-per-clip).
//   · failed/cancelled → markFailed(jobRow); NO auto-refund — refundForAsset no-ops
//                  on the "heygen-" model prefix (mirror-the-provider policy: HeyGen
//                  doesn't refund us, so a failed clip is not refunded to the user).
// Both are status-guarded (pending → done/failed). All best-effort: a DB
// error never fails the status response.
//
// Auth: /api/heygen is registered in src/proxy.ts PROTECTED_PREFIXES.

import { NextRequest, NextResponse } from "next/server";
import { getAiClippingStatus, getClipJobStatus, type AiClippingStatus, type ClipResult } from "@/lib/heygen";
import { markDone, markFailed, findByRequestId, type GeneratedAsset } from "@/lib/generated-assets";
import { refundForAsset } from "@/lib/generation-capture";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import { publicBaseUrlFromHeaders, toPublicUrl } from "@/lib/public-url";
import { generateLocalClipPack, generateLocalRemixClipPack, type ClipProgressEvent } from "@/lib/local-clip-pack";
import { cleanup, downloadToTemp, probeLocalDurationSec, runFfmpeg, tempPath, uploadFileToFal } from "@/lib/ffmpeg-core";
import { getLocalClipRuntimeJob } from "@/lib/local-clip-runtime";
import { getClipLargeJobForUser } from "@/lib/clip-large-upload-store";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const maxDuration = 300;

const CLIP_PACK_PREFIX = "heygen-clip-pack-";

interface ClipJobContext {
  type?: string;
  sourceUrl?: string;
  sourceUrls?: string[];
  childJobIds?: string[];
  requestedClipCount?: number;
  durationType?: string;
  aspectRatio?: "portrait" | "landscape" | "square";
  title?: string;
}

type LocalClipRunStatus = "running" | "completed" | "failed";

interface LocalClipRunState {
  status: LocalClipRunStatus;
  progress: number;
  phase: string;
  message: string;
  clips: ClipResult[];
  failureMessage?: string;
  promise?: Promise<void>;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

declare global {
  // Keep local clip work single-flight across repeated status polls in the same
  // long-lived Node process. DB status guards still protect multi-instance races.
  // eslint-disable-next-line no-var
  var __engintelLocalClipRuns: Map<string, LocalClipRunState> | undefined;
}

const localClipRuns = globalThis.__engintelLocalClipRuns ??= new Map<string, LocalClipRunState>();

function parseClipContext(context: string | null | undefined): ClipJobContext {
  if (!context) return {};
  try {
    const parsed = JSON.parse(context) as ClipJobContext;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function clipCountFromContext(ctx: ClipJobContext): number {
  const n = Number(ctx.requestedClipCount);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(10, Math.round(n)));
}

function publicProxyUrl(url: string | null | undefined, baseUrl: string): string {
  return toPublicUrl(proxify(url), baseUrl);
}

function proxifyClips(clips: ClipResult[], baseUrl: string): ClipResult[] {
  return clips.map((c) => ({
    ...c,
    videoUrl: publicProxyUrl(c.videoUrl, baseUrl),
    thumbnailUrl: publicProxyUrl(c.thumbnailUrl, baseUrl),
  }));
}

function clipsFromAssetUrls(urls: string[], ctx: ClipJobContext): ClipResult[] {
  return urls.map((url, index) => ({
    id: `stored-${index + 1}`,
    status: "completed",
    durationSeconds: ctx.durationType === "60" ? 60 : ctx.durationType === "180" ? 180 : ctx.durationType === "long" ? 240 : 30,
    aspectRatio: ctx.aspectRatio || "",
    title: `爆款短视频 ${index + 1}`,
    viralityScore: Math.max(60, 96 - index * 4),
    thumbnailUrl: "",
    videoUrl: url,
  }));
}

function targetDurationSeconds(durationType?: string): number {
  if (durationType === "60") return 60;
  if (durationType === "180") return 180;
  if (durationType === "long") return 240;
  return 30;
}

function heygenQualityIssue(clips: ClipResult[], requestedClipCount: number, durationType?: string): string | null {
  const completed = clips.filter((c) => c.status === "completed" && c.videoUrl);
  if (completed.length < requestedClipCount) {
    return `HeyGen only returned ${completed.length}/${requestedClipCount} usable clips`;
  }

  const seen = new Set<string>();
  const duplicate = completed.some((clip) => {
    const key = clipFingerprint(clip);
    if (!key) return false;
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
  if (duplicate) return "HeyGen returned duplicate clips";

  const target = targetDurationSeconds(durationType);
  const unknownDuration = completed.find((clip) => !Number.isFinite(clip.durationSeconds) || clip.durationSeconds <= 0);
  if (unknownDuration) {
    return `HeyGen returned a clip without a reliable duration instead of ${target}s`;
  }
  const shortClip = completed.find((clip) => clip.durationSeconds < target - 1);
  if (shortClip) {
    return `HeyGen returned a short clip (${Math.round(shortClip.durationSeconds)}s instead of ${target}s)`;
  }
  const longClip = completed.find((clip) => clip.durationSeconds > target * 1.35);
  if (longClip) {
    return `HeyGen returned an overlong clip (${Math.round(longClip.durationSeconds)}s instead of ${target}s)`;
  }

  return null;
}

function clipFingerprint(clip: ClipResult): string {
  const url = (clip.videoUrl || "").trim();
  if (url) {
    try {
      const parsed = new URL(url);
      const pathname = parsed.pathname.replace(/\/+/g, "/");
      return `${parsed.hostname}${pathname}`;
    } catch {
      return url.split("?")[0];
    }
  }
  return (clip.id || clip.title || "").trim();
}

async function storedClipResponse(
  jobRow: NonNullable<Awaited<ReturnType<typeof findByRequestId>>>,
  ctx: ClipJobContext,
  publicBaseUrl: string,
) {
  const storedClips = clipsFromAssetUrls(jobRow.urls, ctx);
  return NextResponse.json({
    status: "completed",
    progress: 100,
    clips: proxifyClips(storedClips, publicBaseUrl),
  });
}

async function generateLocalFallback(
  ctx: ClipJobContext,
  requestedClipCount: number,
  reason: string,
): Promise<{ clips: ClipResult[]; failureMessage: string } | null> {
  if (!ctx.sourceUrl) return null;
  const clips = await generateLocalClipPack({
    videoUrl: ctx.sourceUrl,
    clipCount: requestedClipCount,
    durationType: ctx.durationType || "30",
    aspectRatio: ctx.aspectRatio || "portrait",
    title: "本地智能高光",
  });
  return {
    clips,
    failureMessage: `${reason}; used local smart highlight fallback with scene/audio scoring and exact ${targetDurationSeconds(ctx.durationType)}s duration.`,
  };
}

async function hasAudio(file: string): Promise<boolean> {
  const { stderr } = await runFfmpeg(["-hide_banner", "-i", file]);
  return /Stream #\d+:\d+.*: Audio:/.test(stderr);
}

async function padClipToTarget(clip: ClipResult, targetSeconds: number): Promise<ClipResult> {
  if (!clip.videoUrl || clip.durationSeconds >= targetSeconds - 1) return clip;
  const src = await downloadToTemp(clip.videoUrl, "mp4");
  const out = tempPath("mp4");
  try {
    const actualDuration = (await probeLocalDurationSec(src)) ?? clip.durationSeconds;
    const audio = await hasAudio(src);
    const padSeconds = Math.max(0, targetSeconds - actualDuration + 0.2);
    const videoFilter = `tpad=stop_mode=clone:stop_duration=${padSeconds},trim=duration=${targetSeconds},setpts=PTS-STARTPTS,setsar=1,fps=30`;
    const args = audio
      ? [
        "-y", "-loglevel", "error",
        "-i", src,
        "-vf", videoFilter,
        "-af", `apad,atrim=duration=${targetSeconds},asetpts=PTS-STARTPTS`,
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-ar", "44100",
        "-ac", "2",
        "-movflags", "+faststart",
        out,
      ]
      : [
        "-y", "-loglevel", "error",
        "-i", src,
        "-vf", videoFilter,
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-an",
        "-movflags", "+faststart",
        out,
      ];
    const result = await runFfmpeg(args);
    if (result.code !== 0) {
      throw new Error(`pad clip failed: ${result.stderr.slice(-400)}`);
    }
    const videoUrl = await uploadFileToFal(out, "video/mp4");
    return {
      ...clip,
      durationSeconds: targetSeconds,
      videoUrl,
      thumbnailUrl: clip.thumbnailUrl || videoUrl,
    };
  } finally {
    cleanup(src, out);
  }
}

async function enforceTargetClipDurations(
  clips: ClipResult[],
  durationType?: string,
): Promise<{ clips: ClipResult[]; adjusted: boolean }> {
  const target = targetDurationSeconds(durationType);
  let adjusted = false;
  const normalized: ClipResult[] = [];
  for (const clip of clips) {
    if (clip.status === "completed" && clip.videoUrl && clip.durationSeconds < target - 1) {
      normalized.push(await padClipToTarget(clip, target));
      adjusted = true;
    } else {
      normalized.push(clip);
    }
  }
  return { clips: normalized, adjusted };
}

async function generateDeferredMultiRemix(
  ctx: ClipJobContext,
  requestedClipCount: number,
  onProgress?: (event: ClipProgressEvent) => void,
): Promise<ClipResult[]> {
  const urls = Array.isArray(ctx.sourceUrls)
    ? ctx.sourceUrls.filter((url): url is string => typeof url === "string" && url.startsWith("https://"))
    : [];
  if (urls.length < 2) {
    throw new Error("多短视频混剪缺少素材");
  }

  return generateLocalRemixClipPack({
    videoUrls: urls,
    clipCount: requestedClipCount,
    durationType: ctx.durationType || "30",
    aspectRatio: ctx.aspectRatio || "portrait",
    title: ctx.title?.trim() || "多短视频混剪",
    onProgress,
  });
}

async function generateDeferredHighlights(
  ctx: ClipJobContext,
  requestedClipCount: number,
  onProgress?: (event: ClipProgressEvent) => void,
): Promise<ClipResult[]> {
  if (!ctx.sourceUrl) {
    throw new Error("智能剪辑缺少源视频");
  }

  return generateLocalClipPack({
    videoUrl: ctx.sourceUrl,
    clipCount: requestedClipCount,
    durationType: ctx.durationType || "30",
    aspectRatio: ctx.aspectRatio || "portrait",
    title: ctx.title?.trim() || "AI 视频剪辑",
    onProgress,
  });
}

function localClipRunResponse(run: LocalClipRunState, publicBaseUrl: string) {
  return NextResponse.json({
    status: run.status === "completed" ? "completed" : run.status === "failed" ? "failed" : "running",
    progress: run.progress,
    phase: run.phase,
    message: run.message,
    failureMessage: run.failureMessage,
    clips: proxifyClips(run.clips, publicBaseUrl),
  });
}

function updateLocalClipRun(jobId: string, patch: Partial<LocalClipRunState>) {
  const run = localClipRuns.get(jobId);
  if (!run) return;
  Object.assign(run, patch);
}

function scheduleLocalClipRunCleanup(jobId: string) {
  const run = localClipRuns.get(jobId);
  if (!run || run.cleanupTimer) return;
  const timer = setTimeout(() => {
    localClipRuns.delete(jobId);
  }, 10 * 60 * 1000);
  timer.unref?.();
  run.cleanupTimer = timer;
}

function startDeferredLocalClipRun(args: {
  jobId: string;
  jobRow: GeneratedAsset | null;
  ctx: ClipJobContext;
  requestedClipCount: number;
}): LocalClipRunState {
  const existing = localClipRuns.get(args.jobId);
  if (existing) return existing;

  const run: LocalClipRunState = {
    status: "running",
    progress: 2,
    phase: "queued",
    message: "任务已提交，等待开始处理",
    clips: [],
  };
  localClipRuns.set(args.jobId, run);

  run.promise = (async () => {
    try {
      const onProgress = (event: ClipProgressEvent) => updateLocalClipRun(args.jobId, {
        progress: event.progress,
        phase: event.phase,
        message: event.message,
      });
      const generated = args.ctx.type === "local-multi-remix"
        ? await generateDeferredMultiRemix(args.ctx, args.requestedClipCount, onProgress)
        : await generateDeferredHighlights(args.ctx, args.requestedClipCount, onProgress);

      updateLocalClipRun(args.jobId, {
        progress: 94,
        phase: "reviewing",
        message: "正在复核片段时长和衔接",
      });
      const { clips, adjusted } = await enforceTargetClipDurations(generated, args.ctx.durationType);

      updateLocalClipRun(args.jobId, {
        progress: 98,
        phase: "uploading",
        message: "正在保存生成结果",
      });
      const latest = await findByRequestId(args.jobId).catch(() => null);
      const row = latest || args.jobRow;
      if (row?.status === "pending") {
        await markDone(row.id, clips.map((clip) => clip.videoUrl), {
          thumbnailUrl: clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
        });
      }

      updateLocalClipRun(args.jobId, {
        status: "completed",
        progress: 100,
        phase: "completed",
        message: "剪辑完成",
        failureMessage: adjusted ? `已自动补足到 ${targetDurationSeconds(args.ctx.durationType)}s` : undefined,
        clips,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      try {
        const latest = await findByRequestId(args.jobId).catch(() => null);
        const row = latest || args.jobRow;
        if (row?.status === "pending") {
          const failed = await markFailed(row.id, message);
          if (failed) await refundForAsset(failed);
        }
      } catch (markErr) {
        console.error("[heygen-clip-status] deferred local mark failed:", String(markErr));
      }
      updateLocalClipRun(args.jobId, {
        status: "failed",
        progress: 100,
        phase: "failed",
        message,
        failureMessage: message,
        clips: [],
      });
    } finally {
      scheduleLocalClipRunCleanup(args.jobId);
    }
  })();
  void run.promise.catch((err) => {
    console.error("[heygen-clip-status] deferred local run crashed:", String(err));
  });

  return run;
}

function decodeClipPackId(jobId: string): string[] {
  if (!jobId.startsWith(CLIP_PACK_PREFIX)) return [];
  try {
    const raw = Buffer.from(jobId.slice(CLIP_PACK_PREFIX.length), "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((childId): childId is string => typeof childId === "string" && childId.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

async function getPackedAiClippingStatus(jobIds: string[], requestedClipCount: number): Promise<AiClippingStatus> {
  const settled = await Promise.allSettled(jobIds.map((jobId) => getAiClippingStatus(jobId)));
  const results = settled
    .filter((r): r is PromiseFulfilledResult<AiClippingStatus> => r.status === "fulfilled")
    .map((r) => r.value);
  const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  const clips = results
    .flatMap((result, jobIndex) =>
      result.clips.map((clip, clipIndex) => ({
        ...clip,
        id: clip.id || `heygen-${jobIndex + 1}-${clipIndex + 1}`,
      })),
    )
    .filter((clip) => clip.status === "completed" && clip.videoUrl)
    .sort((a, b) => b.viralityScore - a.viralityScore)
    .slice(0, requestedClipCount);
  const progress = Math.round(
    settled.reduce((sum, item) => {
      if (item.status === "rejected") return sum + 100;
      return sum + item.value.progress;
    }, 0) / Math.max(1, settled.length),
  );
  const terminalCount = results.filter((r) => r.status === "completed" || r.status === "failed" || r.status === "cancelled").length
    + rejected.length;

  if (clips.length >= requestedClipCount) {
    return { status: "completed", progress: 100, clips };
  }
  if (terminalCount === settled.length) {
    const failures = [
      ...results.map((r) => r.failureMessage).filter((msg): msg is string => !!msg),
      ...rejected.map((r) => r.reason instanceof Error ? r.reason.message : String(r.reason)),
    ];
    return clips.length > 0
      ? {
        status: "completed",
        progress: 100,
        clips,
        failureMessage: failures[0] || `HeyGen only returned ${clips.length} clips`,
      }
      : {
        status: "failed",
        progress: 100,
        clips: [],
        failureMessage: failures[0] || "HeyGen clipping failed",
      };
  }

  const hasRunning = results.some((r) => r.status === "running");
  return {
    status: hasRunning ? "running" : "pending",
    progress,
    clips,
  };
}

async function getSingleClipStatus(jobId: string, ctx: ClipJobContext): Promise<AiClippingStatus> {
  if (ctx.type === "v3-clips") {
    return getClipJobStatus(jobId);
  }
  try {
    return await getClipJobStatus(jobId);
  } catch (err) {
    if (ctx.type === "v3-clips") throw err;
    return getAiClippingStatus(jobId);
  }
}

export async function GET(req: NextRequest) {
  try {
    const publicBaseUrl = publicBaseUrlFromHeaders(req.headers, req.url);
    const id = req.nextUrl.searchParams.get("id");
    if (!id || !id.trim()) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const jobId = id.trim();

    if (jobId.startsWith("large-clip-")) {
      const session = await resolveActiveUserSession(req);
      if (!session.ok || !session.userId) return inactiveSessionResponse(session);
      const durableId = jobId.slice("large-clip-".length);
      const job = await getClipLargeJobForUser(durableId, session.userId);
      if (!job) {
        return NextResponse.json({ error: "Clip job not found" }, { status: 404 });
      }
      if (job.state === "completed") {
        return NextResponse.json({
          status: "completed",
          progress: 100,
          phase: "completed",
          message: job.message,
          clips: job.result,
        });
      }
      if (job.state === "failed" || job.state === "cancelled") {
        return NextResponse.json({
          status: "failed",
          progress: Math.min(99, job.progress),
          phase: "failed",
          message: job.message,
          failureMessage: job.error || job.message,
          clips: [],
        });
      }
      return NextResponse.json({
        status: "running",
        progress: Math.min(99, job.progress),
        phase: job.phase,
        message: job.message,
        clips: [],
      });
    }

    if (jobId.startsWith("local-clip-")) {
      const asset = await findByRequestId(jobId);
      if (!asset) {
        return NextResponse.json({
          status: "running",
          progress: 20,
          clips: [],
        });
      }
      if (asset.status === "failed") {
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: asset.error || "Local clipping failed",
          clips: [],
        });
      }
      if (asset.status === "done") {
        const [, durationText, aspectText] = String(asset.context || "").split(":");
        const durationSeconds = Number(durationText) || 0;
        const aspectRatio = aspectText || "";
        return NextResponse.json({
          status: "completed",
          progress: 100,
          clips: asset.urls.map((url, index) => ({
            id: `local-${index + 1}`,
            status: "completed",
            durationSeconds,
            aspectRatio,
            title: `爆款短视频 ${index + 1}`,
            viralityScore: Math.max(60, 96 - index * 4),
            thumbnailUrl: publicProxyUrl(index === 0 ? asset.thumbnail_url || url : "", publicBaseUrl),
            videoUrl: publicProxyUrl(url, publicBaseUrl),
          })),
        });
      }
      return NextResponse.json({
        status: "running",
        progress: 70,
        clips: [],
      });
    }

    const jobRow = await findByRequestId(jobId);
    const runtimeJob = !jobRow && jobId.startsWith("deferred-clip-")
      ? getLocalClipRuntimeJob(jobId)
      : null;
    const ctx = parseClipContext(jobRow?.context || runtimeJob?.context);

    // Deferred IDs belong to the local ffmpeg pipeline. Without the persisted
    // row their context is unrecoverable, so never fall through to HeyGen.
    if (jobId.startsWith("deferred-clip-") && !jobRow && !runtimeJob) {
      return NextResponse.json({
        status: "failed",
        progress: 100,
        phase: "failed",
        message: "本地剪辑任务不存在或已失效",
        failureMessage: "本地剪辑任务不存在或已失效，请重新提交视频。",
        clips: [],
      });
    }

    const contextChildJobIds = Array.isArray(ctx.childJobIds)
      ? ctx.childJobIds.filter((childId) => typeof childId === "string" && childId.trim().length > 0)
      : [];
    const childJobIds = contextChildJobIds.length > 0 ? contextChildJobIds : decodeClipPackId(jobId);
    const requestedClipCount = ctx.requestedClipCount ? clipCountFromContext(ctx) : Math.max(1, childJobIds.length || 1);

    if (jobId.startsWith(CLIP_PACK_PREFIX) && childJobIds.length === 0) {
      return NextResponse.json({ error: "Packed clip job is missing child jobs" }, { status: 404 });
    }

    if (jobRow?.status === "done" && jobRow.urls.length > 0) {
      return storedClipResponse(jobRow, ctx, publicBaseUrl);
    }

    if (ctx.type === "local-multi-remix" || ctx.type === "local-highlights") {
      if (!jobRow && !runtimeJob) {
        return NextResponse.json({ error: "Clip job not found" }, { status: 404 });
      }
      if (jobRow?.status === "failed") {
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: jobRow.error || (ctx.type === "local-multi-remix" ? "多短视频混剪失败" : "智能剪辑失败"),
          clips: [],
        });
      }

      return localClipRunResponse(startDeferredLocalClipRun({
        jobId,
        jobRow,
        ctx,
        requestedClipCount,
      }), publicBaseUrl);
    }

    let result: AiClippingStatus;
    try {
      result = childJobIds.length > 1
        ? await getPackedAiClippingStatus(childJobIds, requestedClipCount)
        : await getSingleClipStatus(childJobIds[0] || jobId, ctx);
    } catch (err) {
      if (ctx.sourceUrl && requestedClipCount > 0) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          const fallback = await generateLocalFallback(ctx, requestedClipCount, `HeyGen status query failed: ${message}`);
          if (fallback) {
            const normalized = await enforceTargetClipDurations(fallback.clips, ctx.durationType);
            if (jobRow && jobRow.status === "pending") {
              await markDone(jobRow.id, normalized.clips.map((clip) => clip.videoUrl), {
                thumbnailUrl: normalized.clips[0]?.thumbnailUrl || normalized.clips[0]?.videoUrl,
              });
            }
            return NextResponse.json({
              status: "completed",
              progress: 100,
              failureMessage: normalized.adjusted
                ? `${fallback.failureMessage}; auto-padded clips to ${targetDurationSeconds(ctx.durationType)}s`
                : fallback.failureMessage,
              clips: proxifyClips(normalized.clips, publicBaseUrl),
            });
          }
        } catch (fallbackErr) {
          return NextResponse.json({
            status: "failed",
            progress: 100,
            failureMessage: `HeyGen status query failed and local fallback failed: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)}`,
            clips: [],
          });
        }
      }
      throw err;
    }

    if (result.status === "completed") {
      let completed = result.clips
        .filter((c) => c.status === "completed" && c.videoUrl)
        .slice(0, requestedClipCount);
      let failureMessage = result.failureMessage;
      const qualityIssue = heygenQualityIssue(completed, requestedClipCount, ctx.durationType);

      if (qualityIssue && ctx.sourceUrl) {
        try {
          const fallback = await generateLocalFallback(ctx, requestedClipCount, qualityIssue);
          if (fallback) {
            completed = fallback.clips;
            failureMessage = fallback.failureMessage;
          }
        } catch (err) {
          console.error("[heygen-clip-status] local smart fallback failed:", String(err));
          failureMessage = `${qualityIssue}; local smart fallback failed: ${err instanceof Error ? err.message : String(err)}`;
        }
      } else if (qualityIssue) {
        failureMessage = qualityIssue;
      }

      const normalized = await enforceTargetClipDurations(completed, ctx.durationType);
      completed = normalized.clips;
      if (normalized.adjusted) {
        failureMessage = failureMessage
          ? `${failureMessage}; auto-padded clips to ${targetDurationSeconds(ctx.durationType)}s`
          : `auto-padded clips to ${targetDurationSeconds(ctx.durationType)}s`;
      }

      try {
        if (jobRow && jobRow.status === "pending") {
          const urls = completed.map((c) => c.videoUrl);
          const best = completed.reduce<ClipResult | null>(
            (top, c) => (!top || c.viralityScore > top.viralityScore ? c : top),
            null,
          );
          await markDone(jobRow.id, urls, { thumbnailUrl: best?.thumbnailUrl || undefined });
        }
      } catch (err) {
        console.error("[heygen-clip-status] persist completed failed:", String(err));
      }

      return NextResponse.json({
        status: "completed",
        progress: 100,
        failureMessage,
        clips: proxifyClips(completed, publicBaseUrl),
      });
    } else if (result.status === "failed" || result.status === "cancelled") {
      if (ctx.sourceUrl && requestedClipCount > 0) {
        try {
          const fallback = await generateLocalFallback(
            ctx,
            requestedClipCount,
            result.failureMessage || `HeyGen clipping ${result.status}`,
          );
          if (fallback) {
            const normalized = await enforceTargetClipDurations(fallback.clips, ctx.durationType);
            if (jobRow && jobRow.status === "pending") {
              await markDone(jobRow.id, normalized.clips.map((clip) => clip.videoUrl), {
                thumbnailUrl: normalized.clips[0]?.thumbnailUrl || normalized.clips[0]?.videoUrl,
              });
            }
            return NextResponse.json({
              status: "completed",
              progress: 100,
              failureMessage: normalized.adjusted
                ? `${fallback.failureMessage}; auto-padded clips to ${targetDurationSeconds(ctx.durationType)}s`
                : fallback.failureMessage,
              clips: proxifyClips(normalized.clips, publicBaseUrl),
            });
          }
        } catch (err) {
          console.error("[heygen-clip-status] failed-job local smart fallback failed:", String(err));
        }
      }

      try {
        if (jobRow) {
          const failed = await markFailed(
            jobRow.id,
            result.failureMessage || `HeyGen clipping ${result.status}`,
          );
          if (failed) await refundForAsset(failed);
        }
      } catch (err) {
        console.error("[heygen-clip-status] refund-on-fail failed:", String(err));
      }
    }

    return NextResponse.json({
      status: result.status,
      progress: result.progress,
      failureMessage: result.failureMessage,
      clips: proxifyClips(result.clips, publicBaseUrl),
    });
  } catch (err) {
    console.error("[heygen-clip-status] error:", err);
    return safeErrorResponse(err);
  }
}
