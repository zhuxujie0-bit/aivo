import { randomUUID } from "node:crypto";
import { mkdir, statfs } from "node:fs/promises";
import os from "node:os";
import {
  assertClipSourceSet,
  type ClipLargeJobRecord,
} from "@/lib/clip-large-upload-contract";
import {
  claimNextClipLargeJob,
  getClipUploadForUser,
  markClipLargeJobCompleted,
  markClipLargeJobFailed,
  renewClipLargeJobLease,
  updateClipLargeJobProgress,
} from "@/lib/clip-large-upload-store";
import {
  assertPrivateClipStorageConfigured,
  downloadPrivateClipObjectToTemp,
  isVpsClipStorageDriver,
} from "@/lib/clip-private-storage";
import { cleanupExpiredVpsClipInputs } from "@/lib/clip-vps-storage";
import { cleanup } from "@/lib/ffmpeg-core";
import { markDone, markFailed } from "@/lib/generated-assets";
import { refundForAsset } from "@/lib/generation-capture";
import {
  generateLocalClipPack,
  generateLocalRemixClipPack,
  type ClipProgressEvent,
} from "@/lib/local-clip-pack";
import {
  isObjectStorageEnabled,
  uploadGeneratedClipFile,
} from "@/lib/object-storage";
import { getPool } from "@/lib/pg";

const WORKER_INTERVAL_MS = 15_000;
const DEFAULT_LEASE_MS = 60 * 60 * 1_000;
const DEFAULT_MIN_FREE_BYTES = 30 * 1024 ** 3;
const CLIP_LARGE_JOB_CONCURRENCY = 1;
const VPS_INPUT_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1_000;

let started = false;
let running = false;
let lastVpsInputCleanupAt = 0;
const workerId = randomUUID();

function enabled(value: string | undefined): boolean {
  return /^(1|true|yes)$/i.test(value ?? "");
}

function numericEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

function sanitizeFailure(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/(token|secret|key|authorization)\s*[:=]\s*\S+/gi, "$1=[redacted]")
    .slice(0, 500) || "视频剪辑失败";
}

async function assertWorkerDiskSpace(sourceBytes: number): Promise<void> {
  const workDir = process.env.CLIP_WORK_DIR?.trim() || os.tmpdir();
  await mkdir(workDir, { recursive: true });
  const stats = await statfs(workDir);
  const availableBytes = Number(stats.bavail) * Number(stats.bsize);
  const configuredMinimum = numericEnv(
    "CLIP_WORK_DIR_MIN_FREE_BYTES",
    DEFAULT_MIN_FREE_BYTES,
  );
  // Keep room for the private source, ffmpeg intermediates, and output files.
  const requiredBytes = Math.max(configuredMinimum, sourceBytes * 3);
  if (!Number.isFinite(availableBytes) || availableBytes < requiredBytes) {
    throw new Error("视频处理磁盘空间不足，请稍后重试");
  }
}

async function cleanupVpsInputStorageIfDue(): Promise<void> {
  if (!isVpsClipStorageDriver()) return;
  const now = Date.now();
  if (now - lastVpsInputCleanupAt < VPS_INPUT_CLEANUP_INTERVAL_MS) return;
  lastVpsInputCleanupAt = now;

  try {
    await cleanupExpiredVpsClipInputs();
  } catch (error) {
    console.error(
      "[clip-large-worker] VPS input cleanup failed",
      sanitizeFailure(error),
    );
  }
}

function mapPipelineProgress(event: ClipProgressEvent): number {
  return Math.min(98, Math.max(21, Math.round(20 + event.progress * 0.78)));
}

async function processClipLargeJob(
  job: ClipLargeJobRecord,
  leaseMs: number,
): Promise<void> {
  const sourcePaths: string[] = [];
  let lastProgress = Math.min(99, job.progress);
  let lastPhase = job.phase;
  let lastMessage = job.message;
  let progressChain = Promise.resolve();
  let outputIndex = 0;

  const persist = async (
    progress: number,
    phase: string,
    message: string,
  ): Promise<void> => {
    lastProgress = Math.max(lastProgress, Math.min(99, Math.round(progress)));
    lastPhase = phase;
    lastMessage = message;
    const owned = await updateClipLargeJobProgress(
      job.id,
      workerId,
      { progress: lastProgress, phase, message },
      leaseMs,
    );
    if (!owned) throw new Error("视频任务租约已失效");
  };

  const heartbeat = setInterval(() => {
    void renewClipLargeJobLease(job.id, workerId, leaseMs).catch((error) => {
      console.error("[clip-large-worker] lease renewal failed", job.id, String(error));
    });
  }, Math.max(15_000, Math.floor(leaseMs / 3)));
  heartbeat.unref?.();

  try {
    const uploads = [];
    for (const uploadId of job.uploadIds) {
      const upload = await getClipUploadForUser(uploadId, job.userId);
      if (!upload || upload.state !== "ready") {
        throw new Error("视频源未完成上传，请重新提交");
      }
      uploads.push(upload);
    }
    assertClipSourceSet(
      uploads.map((upload) => ({ id: upload.id, bytes: upload.expectedBytes })),
      job.mode,
    );
    await assertWorkerDiskSpace(
      uploads.reduce((total, upload) => total + upload.expectedBytes, 0),
    );

    await persist(2, "downloading", "正在准备私有视频源");
    for (let index = 0; index < uploads.length; index += 1) {
      const upload = uploads[index];
      const path = await downloadPrivateClipObjectToTemp(upload, async (event) => {
        const aggregate = (index + event.progress / 100) / uploads.length;
        await persist(
          2 + aggregate * 18,
          "downloading",
          `正在下载视频源 ${index + 1}/${uploads.length}`,
        );
      });
      sourcePaths.push(path);
    }

    const uploadOwnedOutput = async (file: string, mime: string): Promise<string> => {
      outputIndex += 1;
      const role = mime.startsWith("video/") ? "video" : "preview";
      return uploadGeneratedClipFile(
        job.assetId,
        file,
        mime,
        `${role}-${outputIndex}`,
      );
    };
    const onProgress = (event: ClipProgressEvent): void => {
      progressChain = progressChain.then(() =>
        persist(mapPipelineProgress(event), event.phase, event.message),
      );
    };

    const aspectRatio =
      job.aspectRatio === "landscape" || job.aspectRatio === "square"
        ? job.aspectRatio
        : "portrait";
    const clips = job.mode === "multi"
      ? await generateLocalRemixClipPack({
          videoUrls: sourcePaths.map(() => "private://clip-source"),
          localSourcePaths: sourcePaths,
          clipCount: job.requestedClipCount,
          durationType: job.durationType,
          aspectRatio,
          title: job.title || "多短视频混剪",
          uploadFile: uploadOwnedOutput,
          onProgress,
        })
      : await generateLocalClipPack({
          videoUrl: "private://clip-source",
          localSourcePath: sourcePaths[0],
          clipCount: job.requestedClipCount,
          durationType: job.durationType,
          aspectRatio,
          title: job.title || "AI 视频剪辑",
          uploadFile: uploadOwnedOutput,
          onProgress,
        });
    await progressChain;
    await persist(99, "uploading", "正在保存生成结果");

    const completedAsset = await markDone(
      job.assetId,
      clips.map((clip) => clip.videoUrl),
      { thumbnailUrl: clips[0]?.thumbnailUrl || clips[0]?.videoUrl },
    );
    if (!completedAsset) throw new Error("生成资产保存失败");
    const completed = await markClipLargeJobCompleted(job.id, workerId, clips);
    if (!completed) throw new Error("视频任务完成状态保存失败");
  } catch (error) {
    await progressChain.catch(() => undefined);
    const failure = sanitizeFailure(error);
    const failedAsset = await markFailed(job.assetId, failure).catch(() => null);
    if (failedAsset) await refundForAsset(failedAsset).catch(() => undefined);
    await markClipLargeJobFailed(job.id, workerId, failure).catch(() => false);
    console.error(
      "[clip-large-worker] job failed",
      job.id,
      lastProgress,
      lastPhase,
      lastMessage,
      failure,
    );
  } finally {
    clearInterval(heartbeat);
    cleanup(...sourcePaths);
  }
}

export async function runClipLargeWorkerOnce(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await cleanupVpsInputStorageIfDue();
    const leaseMs = numericEnv("CLIP_LARGE_JOB_LEASE_MS", DEFAULT_LEASE_MS);
    for (let index = 0; index < CLIP_LARGE_JOB_CONCURRENCY; index += 1) {
      const job = await claimNextClipLargeJob(workerId, leaseMs);
      if (!job) break;
      await processClipLargeJob(job, leaseMs);
    }
  } finally {
    running = false;
  }
}

export function startClipLargeWorker(): void {
  if (started || !enabled(process.env.CLIP_LARGE_UPLOAD_ENABLED)) return;
  if (!process.env.DATABASE_URL || !getPool() || !isObjectStorageEnabled()) return;
  try {
    assertPrivateClipStorageConfigured();
  } catch {
    return;
  }
  started = true;
  const timer = setInterval(() => {
    void runClipLargeWorkerOnce().catch((error) => {
      console.error("[clip-large-worker] pass failed", sanitizeFailure(error));
    });
  }, WORKER_INTERVAL_MS);
  timer.unref?.();
  void runClipLargeWorkerOnce().catch((error) => {
    console.error("[clip-large-worker] initial pass failed", sanitizeFailure(error));
  });
}
