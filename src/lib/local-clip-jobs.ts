import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { proxify } from "@/lib/media-proxy";
import type { Generation } from "@/lib/generations";

export interface LocalClipJobRecord {
  requestId: string;
  context: string | null;
  status: "pending" | "done" | "failed";
  progress: number;
  phase: string | null;
  message: string | null;
  meta: Record<string, unknown> | null;
  urls: string[];
  thumbnailUrl: string | null;
  error: string | null;
  updatedAt: string;
}

const STORE_DIR = path.join(os.tmpdir(), "engintel-local-clip-jobs");

function recordPath(requestId: string): string {
  return path.join(STORE_DIR, `${encodeURIComponent(requestId)}.json`);
}

async function ensureDir() {
  await fs.mkdir(STORE_DIR, { recursive: true });
}

async function writeRecordFile(file: string, record: LocalClipJobRecord) {
  await ensureDir();
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(record, null, 2), "utf8");
  await fs.rename(temp, file);
}

export async function saveLocalClipJob(requestId: string, context: string | null): Promise<void> {
  if (!requestId) return;
  await ensureDir();
  const file = recordPath(requestId);
  const record: LocalClipJobRecord = {
    requestId,
    context,
    status: "pending",
    progress: 2,
    phase: "queued",
    message: "任务已进入队列，准备开始分析视频",
    meta: null,
    urls: [],
    thumbnailUrl: null,
    error: null,
    updatedAt: new Date().toISOString(),
  };
  await writeRecordFile(file, record);
}

export async function getLocalClipJob(requestId: string): Promise<LocalClipJobRecord | null> {
  if (!requestId) return null;
  try {
    const raw = await fs.readFile(recordPath(requestId), "utf8");
    const parsed = JSON.parse(raw) as LocalClipJobRecord;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      requestId,
      context: typeof parsed.context === "string" ? parsed.context : null,
      status: parsed.status === "done" || parsed.status === "failed" ? parsed.status : "pending",
      progress: Number.isFinite(Number(parsed.progress)) ? Math.max(0, Math.min(100, Math.round(Number(parsed.progress)))) : 0,
      phase: typeof parsed.phase === "string" ? parsed.phase : null,
      message: typeof parsed.message === "string" ? parsed.message : null,
      meta: parsed.meta && typeof parsed.meta === "object" ? parsed.meta as Record<string, unknown> : null,
      urls: Array.isArray(parsed.urls) ? parsed.urls.filter((u): u is string => typeof u === "string" && u.length > 0) : [],
      thumbnailUrl: typeof parsed.thumbnailUrl === "string" ? parsed.thumbnailUrl : null,
      error: typeof parsed.error === "string" ? parsed.error : null,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function updateLocalClipJob(
  requestId: string,
  patch: Partial<LocalClipJobRecord>,
): Promise<LocalClipJobRecord | null> {
  if (!requestId) return null;
  const current = (await getLocalClipJob(requestId)) ?? {
    requestId,
    context: null,
    status: "pending" as const,
    progress: 0,
    phase: null,
    message: null,
    meta: null,
    urls: [],
    thumbnailUrl: null,
    error: null,
    updatedAt: new Date().toISOString(),
  };
  const next: LocalClipJobRecord = {
    ...current,
    ...patch,
    requestId,
    updatedAt: new Date().toISOString(),
  };
  await writeRecordFile(recordPath(requestId), next);
  return next;
}

export async function markLocalClipJobDone(
  requestId: string,
  urls: string[],
  thumbnailUrl?: string | null,
): Promise<LocalClipJobRecord | null> {
  return updateLocalClipJob(requestId, {
    status: "done",
    progress: 100,
    phase: "completed",
    message: "视频已生成完成",
    urls: urls.filter((u): u is string => typeof u === "string" && u.length > 0),
    thumbnailUrl: thumbnailUrl || null,
    error: null,
  });
}

export async function markLocalClipJobFailed(
  requestId: string,
  error: string,
): Promise<LocalClipJobRecord | null> {
  return updateLocalClipJob(requestId, {
    status: "failed",
    progress: 100,
    phase: "failed",
    message: "视频生成失败",
    error: String(error || "clip job failed").slice(0, 2000),
  });
}

export async function updateLocalClipJobProgress(
  requestId: string,
  patch: {
    progress?: number;
    phase?: string | null;
    message?: string | null;
    meta?: Record<string, unknown> | null;
  },
): Promise<LocalClipJobRecord | null> {
  return updateLocalClipJob(requestId, {
    progress: Number.isFinite(Number(patch.progress)) ? Math.max(0, Math.min(100, Math.round(Number(patch.progress)))) : undefined,
    phase: patch.phase,
    message: patch.message,
    meta: patch.meta,
  });
}

export async function listDoneLocalClipGenerations(limit = 50): Promise<Generation[]> {
  try {
    await ensureDir();
    const files = await fs.readdir(STORE_DIR);
    const records = await Promise.all(
      files
        .filter((file) => file.endsWith(".json"))
        .map(async (file) => getLocalClipJob(decodeURIComponent(file.slice(0, -5)))),
    );
    return records
      .filter((record): record is LocalClipJobRecord => !!record && record.status === "done" && record.urls.length > 0)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, Math.max(1, Math.min(100, Math.floor(limit))))
      .flatMap((record) => {
        const title = titleFromContext(record.context);
        return record.urls.map((url, index) => ({
          id: record.urls.length > 1 ? `${record.requestId}:${index}` : record.requestId,
          thumbnail_url: proxify(index === 0 ? record.thumbnailUrl || url : url),
          media_type: "video" as const,
          prompt_preview: record.urls.length > 1 ? `${title} · ${index + 1}/${record.urls.length}` : title,
          images: [],
          video_url: proxify(url) || url,
          context: record.context || "",
          created_at: record.updatedAt,
        }));
      });
  } catch {
    return [];
  }
}

function titleFromContext(context: string | null): string {
  if (!context) return "AI 视频剪辑";
  try {
    const parsed = JSON.parse(context) as { title?: unknown; type?: unknown };
    if (typeof parsed.title === "string" && parsed.title.trim()) return parsed.title.trim().slice(0, 120);
    if (parsed.type === "local-openai-multi-remix") return "多短视频混剪";
  } catch {}
  return "AI 视频剪辑";
}
