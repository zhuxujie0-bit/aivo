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
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { getAiClippingStatus, getClipJobStatus, type AiClippingStatus, type ClipResult } from "@/lib/heygen";
import { markDone, markFailed, findByRequestId } from "@/lib/generated-assets";
import { refundForAsset } from "@/lib/generation-capture";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import { generateLocalClipPack } from "@/lib/local-clip-pack";
import { generateOpenAIHighlightClips, generateOpenAIMultiRemixClips } from "@/lib/local-openai-clip";
import { stitchVideos } from "@/lib/video-stitch";
import { cleanup, downloadToTemp, probeLocalDurationSec, runFfmpeg, tempPath, uploadFileToFal } from "@/lib/ffmpeg-core";
import { getLocalClipJob, markLocalClipJobDone, markLocalClipJobFailed, updateLocalClipJobProgress } from "@/lib/local-clip-jobs";

export const maxDuration = 300;

const CLIP_PACK_PREFIX = "heygen-clip-pack-";
const LOCAL_CLIP_LOCK_DIR = path.join(os.tmpdir(), "engintel-local-clip-locks");

interface ClipJobContext {
  type?: string;
  sourceUrl?: string;
  sourceUrls?: string[];
  childJobIds?: string[];
  requestedClipCount?: number;
  durationType?: string;
  aspectRatio?: "portrait" | "landscape" | "square";
  transitionStyle?: "classic" | "slide" | "camera";
  language?: string;
  title?: string;
  prompt?: string;
}

async function ensureLocalClipLockDir() {
  await fs.mkdir(LOCAL_CLIP_LOCK_DIR, { recursive: true });
}

function lockPathForJob(jobId: string): string {
  return path.join(LOCAL_CLIP_LOCK_DIR, `${encodeURIComponent(jobId)}.lock`);
}

async function tryAcquireLocalClipLock(jobId: string): Promise<(() => Promise<void>) | null> {
  await ensureLocalClipLockDir();
  const file = lockPathForJob(jobId);
  try {
    const handle = await fs.open(file, "wx");
    await handle.writeFile(String(Date.now()), "utf8");
    await handle.close();
    return async () => {
      await fs.unlink(file).catch(() => {});
    };
  } catch (err: unknown) {
    const code = typeof err === "object" && err && "code" in err ? String((err as { code?: string }).code) : "";
    if (code !== "EEXIST") throw err;
    try {
      const stat = await fs.stat(file);
      const ageMs = Date.now() - stat.mtimeMs;
      if (ageMs > 30 * 60 * 1000) {
        await fs.unlink(file).catch(() => {});
        return tryAcquireLocalClipLock(jobId);
      }
    } catch {}
    return null;
  }
}

function parseClipContext(context: string | null | undefined): ClipJobContext {
  if (!context) return {};
  try {
    const parsed = JSON.parse(context) as ClipJobContext;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function inferLocalClipContext(jobId: string, ctx: ClipJobContext): ClipJobContext {
  if (!jobId.startsWith("local-openai-clip-")) return ctx;
  if (ctx.type === "local-openai-highlights" || ctx.type === "local-openai-multi-remix") {
    return ctx;
  }
  if (Array.isArray(ctx.sourceUrls) && ctx.sourceUrls.length > 1) {
    return { ...ctx, type: "local-openai-multi-remix" };
  }
  return { ...ctx, type: "local-openai-highlights" };
}

function clipCountFromContext(ctx: ClipJobContext): number {
  const n = Number(ctx.requestedClipCount);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(10, Math.round(n)));
}

function proxifyClips(clips: ClipResult[]): ClipResult[] {
  return clips.map((c) => ({
    ...c,
    videoUrl: proxify(c.videoUrl),
    thumbnailUrl: proxify(c.thumbnailUrl),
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
  jobRow: {
    urls: string[];
  },
  ctx: ClipJobContext,
) {
  const storedClips = clipsFromAssetUrls(jobRow.urls, ctx);
  return NextResponse.json({
    status: "completed",
    progress: 100,
    clips: proxifyClips(storedClips),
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
): Promise<ClipResult[]> {
  const urls = Array.isArray(ctx.sourceUrls)
    ? ctx.sourceUrls.filter((url): url is string => typeof url === "string" && url.startsWith("https://"))
    : [];
  if (urls.length < 2) {
    throw new Error("多短视频混剪缺少素材");
  }

  const targetSeconds = targetDurationSeconds(ctx.durationType);
  const remixChunkSec = targetSeconds >= 180 ? 6 : targetSeconds >= 60 ? 4 : 3;
  const stitchedUrl = await stitchVideos(urls, {
    width: ctx.aspectRatio === "landscape" ? 1920 : 1080,
    height: ctx.aspectRatio === "landscape" ? 1080 : ctx.aspectRatio === "square" ? 1080 : 1920,
    minDurationSec: Math.max(30, targetSeconds * Math.max(1, requestedClipCount)),
    remixChunkSec,
  });

  return generateLocalClipPack({
    videoUrl: stitchedUrl,
    clipCount: requestedClipCount,
    durationType: ctx.durationType || "30",
    aspectRatio: ctx.aspectRatio || "portrait",
    title: ctx.title?.trim() || "多短视频混剪",
  });
}

async function generateOpenAIHighlights(
  ctx: ClipJobContext,
  requestedClipCount: number,
  jobId?: string,
): Promise<ClipResult[]> {
  if (!ctx.sourceUrl) {
    throw new Error("长视频高光缺少素材");
  }
  return generateOpenAIHighlightClips({
    sourceUrl: ctx.sourceUrl,
    clipCount: requestedClipCount,
    durationType: ctx.durationType || "30",
    aspectRatio: ctx.aspectRatio || "portrait",
    transitionStyle: ctx.transitionStyle || "classic",
    title: ctx.title?.trim() || "AI 高光片段",
    prompt: ctx.prompt?.trim() || "",
    language: ctx.language?.trim() || "",
    onProgress: jobId
      ? async (event) => {
        await updateLocalClipJobProgress(jobId, {
          progress: event.progress,
          phase: event.phase,
          message: event.message,
          meta: {
            ...((event.storyboard && typeof event.storyboard === "object") ? { storyboard: event.storyboard as Record<string, unknown> } : {}),
          },
        });
      }
      : undefined,
  });
}

async function generateOpenAIMultiRemix(
  ctx: ClipJobContext,
  requestedClipCount: number,
  jobId?: string,
): Promise<ClipResult[]> {
  const urls = Array.isArray(ctx.sourceUrls)
    ? ctx.sourceUrls.filter((url): url is string => typeof url === "string" && url.startsWith("https://"))
    : [];
  if (urls.length < 2) {
    throw new Error("多短视频混剪缺少素材");
  }
  return generateOpenAIMultiRemixClips({
    sourceUrls: urls,
    clipCount: requestedClipCount,
    durationType: ctx.durationType || "30",
    aspectRatio: ctx.aspectRatio || "portrait",
    transitionStyle: ctx.transitionStyle || "classic",
    title: ctx.title?.trim() || "多短视频混剪",
    prompt: ctx.prompt?.trim() || "",
    language: ctx.language?.trim() || "",
    onProgress: jobId
      ? async (event) => {
        await updateLocalClipJobProgress(jobId, {
          progress: event.progress,
          phase: event.phase,
          message: event.message,
          meta: {
            ...((event.storyboard && typeof event.storyboard === "object") ? { storyboard: event.storyboard as Record<string, unknown> } : {}),
          },
        });
      }
      : undefined,
  });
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
    const id = req.nextUrl.searchParams.get("id");
    if (!id || !id.trim()) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const jobId = id.trim();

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
            thumbnailUrl: proxify(index === 0 ? asset.thumbnail_url || url : ""),
            videoUrl: proxify(url),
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
    const localJob = await getLocalClipJob(jobId);
    const ctx = inferLocalClipContext(jobId, parseClipContext(jobRow?.context || localJob?.context));
    const contextChildJobIds = Array.isArray(ctx.childJobIds)
      ? ctx.childJobIds.filter((childId) => typeof childId === "string" && childId.trim().length > 0)
      : [];
    const childJobIds = contextChildJobIds.length > 0 ? contextChildJobIds : decodeClipPackId(jobId);
    const requestedClipCount = ctx.requestedClipCount ? clipCountFromContext(ctx) : Math.max(1, childJobIds.length || 1);

    if (jobId.startsWith(CLIP_PACK_PREFIX) && childJobIds.length === 0) {
      return NextResponse.json({ error: "Packed clip job is missing child jobs" }, { status: 404 });
    }

    if (jobRow?.status === "done" && jobRow.urls.length > 0) {
      if (localJob && localJob.status !== "done") {
        await markLocalClipJobDone(jobId, jobRow.urls, jobRow.urls[0] || null);
      }
      return storedClipResponse(jobRow, ctx);
    }
    if (localJob?.status === "done" && localJob.urls.length > 0) {
      const response = await storedClipResponse(localJob, ctx);
      return response;
    }
    if (localJob?.status === "failed") {
      return NextResponse.json({
        status: "failed",
        progress: localJob.progress || 100,
        phase: localJob.phase,
        message: localJob.message || localJob.error || "Clip job failed",
        failureMessage: localJob.error || "Clip job failed",
        clips: [],
      });
    }

    if (ctx.type === "local-openai-highlights") {
      if (!jobRow && !localJob) {
        return NextResponse.json({ error: "Clip job not found" }, { status: 404 });
      }
      if (jobRow?.status === "failed") {
        if (localJob) {
          await markLocalClipJobFailed(jobId, jobRow.error || "AI 高光剪辑失败");
        }
        return NextResponse.json({
          status: "failed",
          progress: 100,
          phase: "failed",
          message: jobRow.error || "AI 高光剪辑失败",
          failureMessage: jobRow.error || "AI 高光剪辑失败",
          clips: [],
        });
      }
      const release = await tryAcquireLocalClipLock(jobId);
      if (!release) {
        return NextResponse.json({
          status: "running",
          progress: localJob?.progress || 15,
          phase: localJob?.phase || "queued",
          message: localJob?.message || "AI 正在准备剪辑",
          meta: localJob?.meta || null,
          clips: [],
        });
      }
      try {
        const clips = await generateOpenAIHighlights(ctx, requestedClipCount, localJob ? jobId : undefined);
        if (jobRow?.status === "pending") {
          await markDone(jobRow.id, clips.map((clip) => clip.videoUrl), {
            thumbnailUrl: clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
          });
        }
        if (localJob?.status !== "done") {
          await markLocalClipJobDone(
            jobId,
            clips.map((clip) => clip.videoUrl),
            clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
          );
        }
        return NextResponse.json({
          status: "completed",
          progress: 100,
          clips: proxifyClips(clips),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          if (jobRow?.status === "pending") {
            const failed = await markFailed(jobRow.id, message);
            if (failed) await refundForAsset(failed);
          }
          if (localJob) {
            await markLocalClipJobFailed(jobId, message);
          }
        } catch (markErr) {
          console.error("[local-openai-clip-status] long-video mark failed:", String(markErr));
        }
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: message,
          clips: [],
        });
      } finally {
        await release();
      }
    }

    if (ctx.type === "local-openai-multi-remix") {
      if (!jobRow && !localJob) {
        return NextResponse.json({ error: "Clip job not found" }, { status: 404 });
      }
      if (jobRow?.status === "failed") {
        if (localJob) {
          await markLocalClipJobFailed(jobId, jobRow.error || "多短视频混剪失败");
        }
        return NextResponse.json({
          status: "failed",
          progress: 100,
          phase: "failed",
          message: jobRow.error || "多短视频混剪失败",
          failureMessage: jobRow.error || "多短视频混剪失败",
          clips: [],
        });
      }
      const release = await tryAcquireLocalClipLock(jobId);
      if (!release) {
        return NextResponse.json({
          status: "running",
          progress: localJob?.progress || 15,
          phase: localJob?.phase || "queued",
          message: localJob?.message || "AI 正在准备混剪",
          meta: localJob?.meta || null,
          clips: [],
        });
      }
      try {
        const clips = await generateOpenAIMultiRemix(ctx, requestedClipCount, localJob ? jobId : undefined);
        if (jobRow?.status === "pending") {
          await markDone(jobRow.id, clips.map((clip) => clip.videoUrl), {
            thumbnailUrl: clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
          });
        }
        if (localJob?.status !== "done") {
          await markLocalClipJobDone(
            jobId,
            clips.map((clip) => clip.videoUrl),
            clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
          );
        }
        return NextResponse.json({
          status: "completed",
          progress: 100,
          clips: proxifyClips(clips),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          if (jobRow?.status === "pending") {
            const failed = await markFailed(jobRow.id, message);
            if (failed) await refundForAsset(failed);
          }
          if (localJob) {
            await markLocalClipJobFailed(jobId, message);
          }
        } catch (markErr) {
          console.error("[local-openai-clip-status] multi-video mark failed:", String(markErr));
        }
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: message,
          clips: [],
        });
      } finally {
        await release();
      }
    }

    if (ctx.type === "local-multi-remix") {
      if (!jobRow && !localJob) {
        return NextResponse.json({ error: "Clip job not found" }, { status: 404 });
      }
      if (jobRow?.status === "failed") {
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: jobRow.error || "多短视频混剪失败",
          clips: [],
        });
      }

      try {
        const generated = await generateDeferredMultiRemix(ctx, requestedClipCount);
        const { clips, adjusted } = await enforceTargetClipDurations(generated, ctx.durationType);
        if (jobRow?.status === "pending") {
          await markDone(jobRow.id, clips.map((clip) => clip.videoUrl), {
            thumbnailUrl: clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
          });
        } else if (localJob?.status !== "done") {
          await markLocalClipJobDone(
            jobId,
            clips.map((clip) => clip.videoUrl),
            clips[0]?.thumbnailUrl || clips[0]?.videoUrl,
          );
        }
        return NextResponse.json({
          status: "completed",
          progress: 100,
          failureMessage: adjusted ? `已自动补足到 ${targetDurationSeconds(ctx.durationType)}s` : undefined,
          clips: proxifyClips(clips),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          if (jobRow?.status === "pending") {
            const failed = await markFailed(jobRow.id, message);
            if (failed) await refundForAsset(failed);
          } else if (localJob) {
            await markLocalClipJobFailed(jobId, message);
          }
        } catch (markErr) {
          console.error("[heygen-clip-status] deferred multi mark failed:", String(markErr));
        }
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: message,
          clips: [],
        });
      }
    }

    if (jobId.startsWith("local-openai-clip-")) {
      return NextResponse.json({
        status: localJob?.status === "done" ? "completed" : "running",
        progress: localJob?.progress || 15,
        phase: localJob?.phase || "queued",
        message: localJob?.message || "AI 正在处理中",
        failureMessage: localJob?.error || undefined,
        clips: localJob?.urls?.length
          ? proxifyClips(clipsFromAssetUrls(localJob.urls, ctx))
          : [],
      });
    }

    let result: AiClippingStatus;
    try {
      result = childJobIds.length > 1
        ? await getPackedAiClippingStatus(childJobIds, requestedClipCount)
        : await getSingleClipStatus(childJobIds[0] || jobId, ctx);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return NextResponse.json({
        status: "failed",
        progress: 100,
        failureMessage: `HeyGen status query failed: ${message}`,
        clips: [],
      });
    }

    if (result.status === "completed") {
      // Persist one "clip pack" row: all completed clip urls + the highest-virality
      // clip's thumbnail. Best-effort — never fail the status response on a DB error.
      let completed = result.clips
        .filter((c) => c.status === "completed" && c.videoUrl)
        .slice(0, requestedClipCount);
      let failureMessage = result.failureMessage;
      const qualityIssue = heygenQualityIssue(completed, requestedClipCount, ctx.durationType);

      if (qualityIssue) {
        failureMessage = qualityIssue;
      }

      if (qualityIssue && ctx.type !== "v3-clips") {
        try {
          const fallback = await generateLocalFallback(ctx, requestedClipCount, qualityIssue);
          if (fallback) {
            completed = fallback.clips;
            failureMessage = fallback.failureMessage;
          }
        } catch (fallbackErr) {
          console.error("[heygen-clip-status] local fallback failed:", String(fallbackErr));
        }
      }

      try {
        if (jobRow && jobRow.status === "pending") {
          const urls = completed.map((c) => c.videoUrl);
          const best = completed.reduce<ClipResult | null>(
            (top, c) => (!top || c.viralityScore > top.viralityScore ? c : top),
            null,
          );
          await markDone(jobRow.id, urls, { thumbnailUrl: best?.thumbnailUrl || undefined });
        } else if (localJob?.status !== "done") {
          const urls = completed.map((c) => c.videoUrl);
          const best = completed.reduce<ClipResult | null>(
            (top, c) => (!top || c.viralityScore > top.viralityScore ? c : top),
            null,
          );
          await markLocalClipJobDone(jobId, urls, best?.thumbnailUrl || undefined);
        }
      } catch (err) {
        console.error("[heygen-clip-status] persist completed failed:", String(err));
      }

      return NextResponse.json({
        status: "completed",
        progress: 100,
        failureMessage,
        clips: proxifyClips(completed),
      });
    } else if (result.status === "failed" || result.status === "cancelled") {
      // Fail the job row. The refundForAsset call below is now a NO-OP for clips:
      // it returns early on the "heygen-" model prefix (mirror-the-provider policy
      // — HeyGen doesn't refund us, so a failed clip isn't refunded). The call is
      // kept (idempotent, status-guarded) so non-HeyGen jobs would still refund.
      try {
        if (jobRow) {
          const failed = await markFailed(
            jobRow.id,
            result.failureMessage || `HeyGen clipping ${result.status}`,
          );
          if (failed) await refundForAsset(failed);
        } else if (localJob) {
          await markLocalClipJobFailed(jobId, result.failureMessage || `HeyGen clipping ${result.status}`);
        }
      } catch (err) {
        console.error("[heygen-clip-status] refund-on-fail failed:", String(err));
      }
    }

    return NextResponse.json({
      status: result.status,
      progress: result.progress,
      failureMessage: result.failureMessage,
      // proxify the client-facing copy only — markDone above already consumed the raw urls.
      clips: proxifyClips(result.clips),
    });
  } catch (err) {
    console.error("[heygen-clip-status] error:", err);
    return safeErrorResponse(err);
  }
}
