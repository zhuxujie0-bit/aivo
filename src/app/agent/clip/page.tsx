"use client";

// AI 视频剪辑 / Video Studio — 私有大文件上传与异步剪辑向导。
//
// 一条长视频 → N 条带字幕的爆款短片，按 viralityScore 排序。异步（提交 → 轮询）。
//   ① 选择视频（本地文件 → 私有 multipart 上传；链接保留原有直链流程）
//   ② 剪辑设置（时长 / 比例 / 字幕 / 语言 / 创意提示）
//   ③ 生成中（POST /api/heygen/clip → 轮询 /api/heygen/clip-status）
//   ④ 完成（按爆款分排序的片段网格 + 下载）
//
// Brand-locked: 仅用 tokens（bg / sidebar / card / accent #6B4EFF）+ Noto Sans SC，
// 全内联样式，无组件库，无新颜色。双语全部走 t(zh,en)。

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useI18n, useTheme, type ThemeTokens } from "@/components/uiPrefs";
import type { SaveGenerationInput } from "@/lib/generations";
import { downloadGeneratedVideo } from "@/lib/generated-media-download";
import {
  abortClipFileMultipart,
  uploadClipFileMultipart,
  type ClipMultipartUploadProgress,
} from "@/lib/clip-large-upload-client";

const FONT = "'Noto Sans SC', sans-serif";

const MAX_LOCAL_CLIP_BYTES = 10 * 1024 ** 3;
const CLIP_COST = 150;

function isSupportedLocalClip(file: File): boolean {
  return /\.(mp4|mov|webm)$/i.test(file.name);
}

function formatTransferBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.max(0, Math.round(bytes))} B`;
}

// 选中态统一用紫色半透明（与侧栏 rgba(107,78,255,…) 一致），不引入新颜色。
const ACCENT_TINT = "rgba(107,78,255,0.14)";
const ACCENT_TINT_SOFT = "rgba(107,78,255,0.08)";
const ACCENT_BORDER = "rgba(107,78,255,0.45)";

type DurationType = "30" | "60" | "180" | "long";
type AspectRatio = "portrait" | "landscape" | "square";
type CaptionStyle = "classic" | "bold";
type TransitionStyle = "classic" | "slide" | "camera";
type SourceMethod = "upload" | "link";
type ClipMode = "single" | "multi";
type JobStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

interface MultiSource {
  id: string;
  name: string;
  url?: string;
  uploadId?: string;
  bytes?: number;
  kind: SourceMethod;
}

interface ClipResult {
  id: string;
  status: "pending" | "completed" | "failed";
  durationSeconds: number;
  aspectRatio: AspectRatio;
  title: string;
  viralityScore: number;
  thumbnailUrl: string;
  videoUrl: string;
}

interface ClipStatusResponse {
  status: JobStatus;
  progress: number;
  phase?: string;
  message?: string;
  meta?: Record<string, unknown> | null;
  failureMessage?: string;
  clips: ClipResult[];
}

const LOCAL_CLIP_GENERATIONS_KEY = "engintel:local-clip-generations:v1";

async function saveGeneration(p: SaveGenerationInput): Promise<void> {
  await fetch("/api/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(p),
  });
}

async function markGenerationComplete(assetId: string, urls: string[], thumbnailUrl?: string): Promise<void> {
  await fetch("/api/generations", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assetId, urls, thumbnailUrl }),
  });
}

function saveLocalClipGenerations(
  jobId: string,
  clips: ClipResult[],
  promptPreview: string,
  context: string,
): void {
  if (typeof window === "undefined") return;
  const now = new Date().toISOString();
  const next = clips
    .filter((clip) => clip.status === "completed" && !!clip.videoUrl)
    .map((clip, index) => ({
      id: `local-clip-${jobId}:${index}`,
      thumbnail_url: clip.thumbnailUrl || clip.videoUrl,
      media_type: "video" as const,
      prompt_preview: clips.length > 1 ? `${promptPreview} · ${index + 1}/${clips.length}` : promptPreview,
      images: [],
      video_url: clip.videoUrl,
      context,
      created_at: now,
    }));
  if (next.length === 0) return;
  try {
    const raw = window.localStorage.getItem(LOCAL_CLIP_GENERATIONS_KEY);
    const existing = raw ? JSON.parse(raw) : [];
    const oldItems = Array.isArray(existing) ? existing : [];
    const seen = new Set<string>();
    const merged = [...next, ...oldItems].filter((item) => {
      const key = typeof item?.video_url === "string" && item.video_url ? item.video_url : item?.id;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    window.localStorage.setItem(LOCAL_CLIP_GENERATIONS_KEY, JSON.stringify(merged.slice(0, 80)));
  } catch (err) {
    console.error("[clip-local-generation-save]", err);
  }
}

// 顶部工作室分区：仅 AI 剪辑可用，其余为「即将上线」占位。
const STUDIO_TABS = [
  { id: "clips", zh: "AI 剪辑", en: "Clips", enabled: true },
  { id: "translate", zh: "视频翻译", en: "Translate", enabled: false },
  { id: "captions", zh: "字幕", en: "Captions", enabled: false },
  { id: "lipsync", zh: "对口型", en: "Lipsync", enabled: false },
] as const;

export default function ClipStudioPage() {
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const { tokens } = useTheme();
  const c = useMemo(() => makeColors(tokens), [tokens]);

  // ── 工作室分区（仅 clips 有逻辑）──────────────────────────────────────────
  const [studioTab, setStudioTab] = useState<string>("clips");

  // ── 向导位置 ────────────────────────────────────────────────────────────
  const [step, setStep] = useState(1);
  const [maxStep, setMaxStep] = useState(1);

  // ── ① 来源 ───────────────────────────────────────────────────────────────
  const [clipMode, setClipMode] = useState<ClipMode>("single");
  const [method, setMethod] = useState<SourceMethod>("upload");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceUploadId, setSourceUploadId] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [multiSources, setMultiSources] = useState<MultiSource[]>([]);
  const [title, setTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<ClipMultipartUploadProgress | null>(null);
  const [uploadedName, setUploadedName] = useState("");
  const [fallbackNote, setFallbackNote] = useState("");
  const [canResumeUpload, setCanResumeUpload] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // ── ② 设置 ───────────────────────────────────────────────────────────────
  // 片段时长：单选（HeyGen duration_types 接受 1-4 个，这里固定送单档）。
  const [duration, setDuration] = useState<DurationType>("30");
  const [clipCount, setClipCount] = useState(5);
  // 发布平台：单选；每个平台硬编码到对应画面比例（HeyGen 仅 portrait/landscape/square）。
  const [platform, setPlatform] = useState<string>("douyin");
  const aspect: AspectRatio =
    PLATFORM_OPTIONS.find((p) => p.id === platform)?.ratio ?? "portrait";
  const [transitionStyle, setTransitionStyle] = useState<TransitionStyle>("classic");
  const [captions, setCaptions] = useState(true);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>("classic");
  const [language, setLanguage] = useState(""); // "" = 自动检测 (omit field)
  const [editorial, setEditorial] = useState("");

  // ── ③ 生成 / 轮询 ───────────────────────────────────────────────────────
  const [jobStatus, setJobStatus] = useState<JobStatus>("pending");
  const [progress, setProgress] = useState(0);
  const [jobPhase, setJobPhase] = useState<string>("queued");
  const [jobMessage, setJobMessage] = useState<string>("");
  const [clips, setClips] = useState<ClipResult[]>([]);

  // ── 共享 ─────────────────────────────────────────────────────────────────
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const [insufficient, setInsufficient] = useState<{ balance: number; needed: number } | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollInFlightRef = useRef(false);
  const jobIdRef = useRef<string>("");
  const assetIdRef = useRef<string>("");
  const persistedJobIdsRef = useRef<Set<string>>(new Set());
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeUploadIdRef = useRef("");
  const retryFilesRef = useRef<File[]>([]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // 卸载时停止轮询与当前浏览器传输；服务端会保留已完成分片供下次续传。
  useEffect(
    () => () => {
      stopPolling();
      uploadAbortRef.current?.abort();
    },
    [stopPolling],
  );

  // 离开第③步（如用户跳回上一步）时停止轮询，避免任务完成把人「拽」到第④步。
  useEffect(() => {
    if (step !== 3) stopPolling();
  }, [step, stopPolling]);

  const downloadVideo = useCallback(
    async (videoUrl: string, filename?: string) => {
      setError("");
      setDownloadingUrl(videoUrl);
      try {
        await downloadGeneratedVideo({
          url: videoUrl,
          filename: filename || `aivo-clip-${Date.now()}.mp4`,
        });
      } catch (e) {
        console.error("[clip-download]", e);
        setError(
          t(
            "下载失败，请稍后重试。",
            "Download failed. Please try again.",
          ),
        );
      } finally {
        setDownloadingUrl((current) => (current === videoUrl ? null : current));
      }
    },
    [t],
  );

  function goStep(n: number) {
    setError("");
    setStep(n);
    setMaxStep((m) => Math.max(m, n));
  }

  const activeMultiSources = multiSources.filter((source) => source.kind === method);
  const sourceReady =
    clipMode === "multi"
      ? activeMultiSources.length >= 2
      : method === "upload"
        ? Boolean(sourceUploadId)
        : Boolean(sourceUrl);

  function switchClipMode(next: ClipMode) {
    setClipMode(next);
    setError("");
    setFallbackNote("");
    setMaxStep(1);
    setStep(1);
  }

  // ── ① 本地文件仅走私有 multipart；公开链接继续沿用原有分支 ───────────────
  const uploadLocalFiles = useCallback(
    async (files: File[], mode: ClipMode) => {
      const list = files.filter(isSupportedLocalClip);
      if (list.length === 0 || list.length !== files.length) {
        setError(t("仅支持 MP4、MOV 或 WebM 视频", "Only MP4, MOV, or WebM videos are supported"));
        return;
      }
      const selectedBytes = list.reduce((sum, file) => sum + file.size, 0);
      const existingBytes =
        mode === "multi"
          ? multiSources
              .filter((source) => source.kind === "upload")
              .reduce((sum, source) => sum + (source.bytes || 0), 0)
          : 0;
      if (selectedBytes + existingBytes > MAX_LOCAL_CLIP_BYTES) {
        setError(
          mode === "multi"
            ? t("混剪本地素材合计不能超过 10GB", "Local remix sources cannot exceed 10GB in total")
            : t("单个视频不能超过 10GB", "A single video cannot exceed 10GB"),
        );
        return;
      }

      const controller = new AbortController();
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = controller;
      retryFilesRef.current = list;
      activeUploadIdRef.current = "";
      setError("");
      setFallbackNote("");
      setCanResumeUpload(false);
      setUploading(true);
      setUploadProgress(null);

      try {
        for (let index = 0; index < list.length; index += 1) {
          const file = list[index];
          retryFilesRef.current = list.slice(index);
          setUploadedName(file.name);
          const result = await uploadClipFileMultipart(file, {
            signal: controller.signal,
            onProgress: (next) => {
              activeUploadIdRef.current = next.uploadId;
              setUploadProgress(next);
            },
          });
          if (mode === "single") {
            setSourceUploadId(result.uploadId);
            if (!title.trim()) setTitle(file.name);
          } else {
            setMultiSources((previous) => {
              if (previous.some((source) => source.uploadId === result.uploadId)) return previous;
              return [
                ...previous,
                {
                  id: `upload-${result.uploadId}`,
                  name: file.name,
                  uploadId: result.uploadId,
                  bytes: file.size,
                  kind: "upload",
                },
              ];
            });
            if (!title.trim() && index === 0) setTitle(file.name);
          }
        }
        retryFilesRef.current = [];
        setCanResumeUpload(false);
      } catch (uploadError) {
        const cancelled = uploadError instanceof DOMException && uploadError.name === "AbortError";
        setCanResumeUpload(retryFilesRef.current.length > 0);
        setFallbackNote(
          cancelled
            ? t(
                "上传已暂停。可继续上传，或重新选择同一文件恢复已完成分片。",
                "Upload paused. Resume now, or reselect the same file to reuse completed parts.",
              )
            : t(
                "传输中断，已完成分片已保存。点击继续上传即可断点续传。",
                "Transfer interrupted. Completed parts were saved; choose Resume upload to continue.",
              ),
        );
        if (!cancelled) {
          setError(uploadError instanceof Error ? uploadError.message : t("上传失败", "Upload failed"));
        }
      } finally {
        if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
        setUploading(false);
      }
    },
    [multiSources, t, title],
  );

  const handleFile = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      setSourceUploadId("");
      await uploadLocalFiles([file], "single");
    },
    [uploadLocalFiles],
  );

  const handleMultiFiles = useCallback(
    async (files: FileList | File[] | undefined | null) => {
      const list = Array.from(files || []);
      if (list.length === 0) {
        setError(t("请选择视频文件", "Please choose video files"));
        return;
      }
      await uploadLocalFiles(list, "multi");
    },
    [t, uploadLocalFiles],
  );

  const resumeUpload = useCallback(() => {
    const files = retryFilesRef.current;
    if (files.length === 0) return;
    void uploadLocalFiles(files, clipMode);
  }, [clipMode, uploadLocalFiles]);

  const cancelUpload = useCallback(async () => {
    uploadAbortRef.current?.abort();
    const uploadId = activeUploadIdRef.current;
    if (uploadId) {
      try {
        await abortClipFileMultipart(uploadId);
      } catch (abortError) {
        setError(abortError instanceof Error ? abortError.message : t("取消上传失败", "Failed to cancel upload"));
      }
    }
  }, [t]);

  function applyLink() {
    const url = linkInput.trim();
    if (!/^https:\/\//i.test(url)) {
      setError(t("请输入以 https:// 开头的公开视频直链", "Enter a public https:// direct video URL"));
      return;
    }
    setError("");
    setSourceUrl(url);
  }

  function applyMultiLinks() {
    const urls = linkInput
      .split(/[\n,，\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const validUrls = urls.filter((url) => /^https:\/\//i.test(url));
    if (validUrls.length === 0) {
      setError(t("请输入至少一个以 https:// 开头的视频直链", "Enter at least one public https:// direct video URL"));
      return;
    }
    setError("");
    setMultiSources((prev) => {
      const known = new Set(prev.map((item) => item.url));
      const added = validUrls
        .filter((url) => !known.has(url))
        .map((url, index) => ({
          id: `link-${Date.now()}-${index}`,
          name: url.split("/").pop() || t("视频链接", "Video link"),
          url,
          kind: "link" as const,
        }));
      return [...prev, ...added];
    });
    setLinkInput("");
  }

  function removeMultiSource(id: string) {
    setMultiSources((prev) => prev.filter((item) => item.id !== id));
  }

  // ── ③ 提交剪辑任务 + 轮询 ────────────────────────────────────────────────
  async function startJob() {
    if (!sourceReady) {
      setError(t("请先提供视频来源", "Provide a video source first"));
      return;
    }
    if (!duration) {
      setError(t("请选择片段时长", "Select a clip length"));
      return;
    }
    setError("");
    setInsufficient(null);
    setBusy(true);
    try {
      const countHint = `Generate up to ${clipCount} distinct viral clips. Prioritize separate hooks, non-overlapping moments, product highlights, and direct calls to action.`;
      const promptText = [editorial.trim(), countHint].filter(Boolean).join("\n");
      const localSources = multiSources.filter((source) => source.kind === "upload");
      const linkSources = multiSources.filter((source) => source.kind === "link");
      const body: Record<string, unknown> = {
        ...(clipMode === "multi" && method === "upload"
          ? { clipUploadIds: localSources.map((source) => source.uploadId).filter(Boolean) }
          : clipMode === "multi"
            ? { videoUrls: linkSources.map((source) => source.url).filter(Boolean) }
            : method === "upload"
              ? { clipUploadId: sourceUploadId }
              : { videoUrl: sourceUrl }),
        clipCount,
        durationTypes: durationTypesForClipCount(duration, clipCount),
        aspectRatio: aspect,
        transitionStyle,
        captions,
      };
      if (title.trim()) body.title = title.trim().slice(0, 255);
      if (language) body.inputLanguage = language;
      if (captions) body.captionStyle = captionStyle;
      if (promptText) body.prompt = promptText.slice(0, 500);

      const res = await fetch("/api/clip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 402) {
        setInsufficient({
          balance: typeof data.balance === "number" ? data.balance : 0,
          needed: typeof data.needed === "number" ? data.needed : CLIP_COST,
        });
        setBusy(false);
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || t(`提交失败 (${res.status})`, `Submit failed (${res.status})`));
      }

      const clipJobId: string = data.clipJobId;
      if (!clipJobId) throw new Error(t("未返回任务 ID", "No job id returned"));
      jobIdRef.current = clipJobId;
      assetIdRef.current = typeof data.assetId === "string" ? data.assetId : "";
      persistedJobIdsRef.current.delete(clipJobId);

      // 进入生成步骤并开始轮询。
      setJobStatus("pending");
      setProgress(2);
      setJobPhase("queued");
      setJobMessage(t("任务已提交，准备开始分析视频", "Job submitted — preparing analysis"));
      setClips([]);
      goStep(3);
      startPolling(clipJobId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const poll = useCallback(
    async (id: string) => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      setJobStatus("running");
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
      try {
        const res = await fetch(`/api/clip-status?id=${encodeURIComponent(id)}`, { signal: controller.signal });
        const data = (await res.json().catch(() => ({}))) as Partial<ClipStatusResponse> & { error?: string };
        if (jobIdRef.current !== id) return;
        if (!res.ok) {
          const message = typeof data.failureMessage === "string" && data.failureMessage
            ? data.failureMessage
            : typeof data.error === "string" && data.error
              ? data.error
              : t(`剪辑任务请求失败 (${res.status})`, `Clip job request failed (${res.status})`);
          setJobStatus("failed");
          setProgress(100);
          setJobPhase("failed");
          setJobMessage(message);
          stopPolling();
          return;
        }
        if (!data.status) {
          setJobStatus("failed");
          setProgress(100);
          setJobPhase("failed");
          setJobMessage(t("剪辑任务返回了无效状态，请重新提交视频。", "The clip job returned an invalid status. Please submit the video again."));
          stopPolling();
          return;
        }
        setJobStatus(data.status);
        setProgress(typeof data.progress === "number" ? data.progress : 0);
        setJobPhase(typeof data.phase === "string" ? data.phase : "queued");
        setJobMessage(typeof data.message === "string" ? data.message : "");
        if (Array.isArray(data.clips)) {
          // HeyGen sometimes returns an empty aspect_ratio on a clip; fall back to
          // the ratio the user selected so the card labels + frames it correctly.
          setClips(
            data.clips.map((cl) =>
              cl.aspectRatio === "portrait" || cl.aspectRatio === "landscape" || cl.aspectRatio === "square"
                ? cl
                : { ...cl, aspectRatio: aspect },
            ),
          );
        }

        if (data.status === "completed" || data.status === "failed" || data.status === "cancelled") {
          stopPolling();
          if (data.status === "completed") {
            const completed = (data.clips || []).filter((clip) => clip.status === "completed" && !!clip.videoUrl);
            if (completed.length > 0 && !persistedJobIdsRef.current.has(id)) {
              persistedJobIdsRef.current.add(id);
              const urls = completed.map((clip) => clip.videoUrl).filter(Boolean);
              const thumbnailUrl = completed[0]?.thumbnailUrl || completed[0]?.videoUrl || "";
              const promptPreview = (
                title.trim()
                || (clipMode === "multi"
                  ? t("多短视频混剪", "Multi-video remix")
                  : t("AI 视频剪辑", "AI video clipping"))
              ).slice(0, 280);
              const context = JSON.stringify({
                surface: "agent-clip",
                mode: clipMode,
                duration,
                clipCount,
                platform,
                aspect,
                transitionStyle,
              });
              saveLocalClipGenerations(id, completed, promptPreview, context);
              try {
                if (assetIdRef.current) {
                  await markGenerationComplete(assetIdRef.current, urls, thumbnailUrl);
                } else {
                  await saveGeneration({
                    thumbnailUrl,
                    mediaType: "video",
                    promptPreview,
                    videoUrls: urls,
                    context,
                  });
                }
              } catch (persistErr) {
                console.error("[clip-save-generation]", persistErr);
              }
            }
            goStep(4);
          } else {
            const providerMessage = data.failureMessage?.trim();
            setError(
              data.status === "cancelled"
                ? providerMessage || t("任务已取消。", "The job was cancelled.")
                : providerMessage
                  ? t(`生成失败：${providerMessage}`, `Generation failed: ${providerMessage}`)
                  : t("生成失败，请重试。", "Generation failed — please try again."),
            );
          }
        }
      } catch {
        if (jobIdRef.current !== id) return;
        setJobStatus("failed");
        setProgress(100);
        setJobPhase("failed");
        setJobMessage(
          t(
            "剪辑任务状态检查超时或网络错误，请检查网络后重试。",
            "The clip status check timed out or hit a network error. Check your connection and try again.",
          ),
        );
        stopPolling();
      } finally {
        window.clearTimeout(timeoutId);
        pollInFlightRef.current = false;
      }
    },
    [stopPolling, t, aspect, title, clipMode, duration, clipCount, platform, transitionStyle],
  );

  function startPolling(id: string) {
    stopPolling();
    pollInFlightRef.current = false;
    void poll(id); // 立即拉一次
    pollRef.current = setInterval(() => void poll(id), 4000);
  }

  function retryJob() {
    setError("");
    stopPolling();
    goStep(2);
  }

  function resetAll() {
    stopPolling();
    jobIdRef.current = "";
    assetIdRef.current = "";
    persistedJobIdsRef.current.clear();
    setStep(1);
    setMaxStep(1);
    setClipMode("single");
    setMethod("upload");
    setSourceUrl("");
    setLinkInput("");
    setMultiSources([]);
    setTitle("");
    setUploadedName("");
    setFallbackNote("");
    setDuration("30");
    setClipCount(5);
    setPlatform("douyin");
    setCaptions(true);
    setCaptionStyle("classic");
    setLanguage("");
    setEditorial("");
    setJobStatus("pending");
    setProgress(0);
    setClips([]);
    setError("");
    setInsufficient(null);
    setPlayingId(null);
  }

  const completedClips = useMemo(
    () => clips.filter((cl) => cl.status === "completed"),
    [clips],
  );
  const sortedClips = useMemo(
    () => [...completedClips].sort((a, b) => b.viralityScore - a.viralityScore),
    [completedClips],
  );

  useEffect(() => {
    if (step !== 4 || completedClips.length === 0) return;
    const promptPreview = (
      title.trim()
      || (clipMode === "multi"
        ? t("多短视频混剪", "Multi-video remix")
        : t("AI 视频剪辑", "AI video clipping"))
    ).slice(0, 280);
    const context = JSON.stringify({
      surface: "agent-clip",
      mode: clipMode,
      duration,
      clipCount,
      platform,
      aspect,
      transitionStyle,
    });
    saveLocalClipGenerations(
      jobIdRef.current || `visible-${completedClips[0]?.videoUrl || Date.now()}`,
      completedClips,
      promptPreview,
      context,
    );
  }, [step, completedClips, title, clipMode, duration, clipCount, platform, aspect, transitionStyle, t]);

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: "100dvh", background: "transparent", fontFamily: FONT, color: c.text }}>
      <div
        style={{
          maxWidth: 1040,
          margin: "0 auto",
          padding: isMobile ? "18px 14px 100px" : "32px 28px 80px",
        }}
      >
        {/* header */}
        <div style={{ marginBottom: 14 }}>
          <h1 style={{ fontSize: isMobile ? 22 : 28, fontWeight: 800, margin: 0, letterSpacing: 0.5 }}>
            {t("AI 视频剪辑", "AI Video Studio")}
          </h1>
          <p style={{ color: c.sub, fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
            {t(
              "上传一条长视频剪出短片，或准备多个短视频素材做混剪入口。",
              "Upload one long video for clips, or prepare multiple short-video sources for remixing.",
            )}
          </p>
        </div>

        {/* studio tab bar */}
        <div style={{ display: "flex", gap: isMobile ? 6 : 10, flexWrap: "wrap", marginBottom: 18 }}>
          {STUDIO_TABS.map((tab) => {
            const active = tab.id === studioTab && tab.enabled;
            return (
              <button
                key={tab.id}
                onClick={() => tab.enabled && setStudioTab(tab.id)}
                disabled={!tab.enabled}
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: isMobile ? "8px 12px" : "9px 16px",
                  borderRadius: 10,
                  border: `1px solid ${active ? ACCENT_BORDER : c.border}`,
                  background: active ? ACCENT_TINT : "transparent",
                  color: active ? c.accent : tab.enabled ? c.text : c.faint,
                  fontSize: isMobile ? 13 : 14,
                  fontWeight: active ? 700 : 500,
                  cursor: tab.enabled ? "pointer" : "not-allowed",
                  fontFamily: FONT,
                  opacity: tab.enabled ? 1 : 0.7,
                }}
              >
                {t(tab.zh, tab.en)}
                {!tab.enabled && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      padding: "2px 6px",
                      borderRadius: 999,
                      background: ACCENT_TINT_SOFT,
                      color: c.accent,
                      letterSpacing: 0.3,
                    }}
                  >
                    {t("即将上线", "Soon")}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* stepper */}
        <Stepper step={step} maxStep={maxStep} onJump={goStep} isMobile={isMobile} c={c} t={t} />

        {/* error banner */}
        {error && (
          <div
            style={{
              margin: "16px 0 0",
              padding: "12px 14px",
              background: c.dangerTint,
              border: `1px solid ${c.danger}`,
              borderRadius: 10,
              color: c.danger,
              fontSize: 13,
              lineHeight: 1.6,
            }}
          >
            {error}
          </div>
        )}

        {/* main work area */}
        <div
          style={{
            marginTop: 18,
            background: c.panel,
            border: `1px solid ${c.border}`,
            borderRadius: 16,
            padding: isMobile ? 16 : 28,
            minHeight: 340,
            position: "relative",
          }}
        >
          {busy && <BusyOverlay msg={t("正在提交…", "Submitting…")} c={c} />}

          {/* ─────────── STEP 1 — 来源 ─────────── */}
          {step === 1 && (
            <div>
              <SectionTitle n={1} title={t("选择视频", "Source video")} c={c} />

              <Label c={c}>{t("剪辑模式", "Clip mode")}</Label>
              <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
                <SegBtn
                  active={clipMode === "single"}
                  onClick={() => switchClipMode("single")}
                  c={c}
                >
                  {t("长视频剪短视频", "Long video to clips")}
                </SegBtn>
                <SegBtn
                  active={clipMode === "multi"}
                  onClick={() => switchClipMode("multi")}
                  c={c}
                >
                  {t("多短视频混剪", "Multi-short remix")}
                </SegBtn>
              </div>

              {/* method toggle */}
              <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                <SegBtn
                  active={method === "upload"}
                  onClick={() => setMethod("upload")}
                  c={c}
                >
                  {t("上传视频", "Upload")}
                </SegBtn>
                <SegBtn
                  active={method === "link"}
                  onClick={() => setMethod("link")}
                  c={c}
                >
                  {t("粘贴链接", "Paste link")}
                </SegBtn>
              </div>

              {clipMode === "multi" && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: "12px 14px",
                    background: ACCENT_TINT_SOFT,
                    border: `1px solid ${ACCENT_BORDER}`,
                    borderRadius: 10,
                    color: c.sub,
                    fontSize: 12.5,
                    lineHeight: 1.7,
                  }}
                >
                  {t(
                    "添加 2 个以上短视频素材，AI 将帮你组合高光片段，生成更适合发布的混剪短片。",
                    "Add at least 2 short-video sources. AI will combine highlight moments into remix clips ready to publish.",
                  )}
                </div>
              )}

              {fallbackNote && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: "10px 14px",
                    background: ACCENT_TINT_SOFT,
                    border: `1px solid ${ACCENT_BORDER}`,
                    borderRadius: 10,
                    color: c.sub,
                    fontSize: 12.5,
                    lineHeight: 1.6,
                  }}
                >
                  ⓘ {fallbackNote}
                </div>
              )}

              {method === "upload" && clipMode === "single" && (
                <div>
                  <input
                    id="clip-file-input"
                    type="file"
                    accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                    disabled={uploading}
                    style={{ display: "none" }}
                    onChange={(e) => {
                      void handleFile(e.target.files?.[0]);
                      e.currentTarget.value = "";
                    }}
                  />
                  <label
                    htmlFor="clip-file-input"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      handleFile(e.dataTransfer.files?.[0]);
                    }}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 10,
                      padding: isMobile ? "32px 16px" : "44px 20px",
                      borderRadius: 14,
                      border: `1.5px dashed ${dragOver || sourceUploadId ? ACCENT_BORDER : c.border}`,
                      background: dragOver ? ACCENT_TINT : sourceUploadId ? ACCENT_TINT_SOFT : c.card,
                      cursor: uploading ? "wait" : "pointer",
                      textAlign: "center",
                      transition: "background 0.15s, border-color 0.15s",
                    }}
                  >
                    <svg width="38" height="38" fill="none" stroke={c.accent} strokeWidth="1.6" viewBox="0 0 24 24">
                      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
                      <path d="M12 11v6M9 14l3-3 3 3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {sourceUploadId ? (
                      <>
                        <div style={{ fontSize: 14, color: c.accent, fontWeight: 700 }}>
                          ✓ {t("私有视频已就绪", "Private video ready")}
                        </div>
                        <div style={{ fontSize: 12, color: c.sub, wordBreak: "break-all" }}>
                          {uploadedName}
                        </div>
                        <div style={{ fontSize: 11, color: c.faint }}>
                          {t("点击可重新选择", "Click to replace")}
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: 14, color: c.text, fontWeight: 600 }}>
                          {t("拖放视频到此处，或点击选择", "Drag & drop a video, or click to choose")}
                        </div>
                        <div style={{ fontSize: 11.5, color: c.faint, lineHeight: 1.5 }}>
                          {t(
                            "MP4/MOV/WebM，最大 10GB",
                            "MP4/MOV/WebM, max 10GB",
                          )}
                        </div>
                      </>
                    )}
                  </label>
                  {(uploading || canResumeUpload) && (
                    <UploadTransferPanel
                      progress={uploadProgress}
                      fileName={uploadedName}
                      uploading={uploading}
                      canResume={canResumeUpload}
                      onResume={resumeUpload}
                      onCancel={() => void cancelUpload()}
                      c={c}
                      t={t}
                    />
                  )}
                </div>
              )}

              {method === "upload" && clipMode === "multi" && (
                <div>
                  <input
                    id="clip-multi-file-input"
                    type="file"
                    accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                    multiple
                    disabled={uploading}
                    style={{ display: "none" }}
                    onChange={(e) => {
                      void handleMultiFiles(e.target.files);
                      e.currentTarget.value = "";
                    }}
                  />
                  <label
                    htmlFor="clip-multi-file-input"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      handleMultiFiles(e.dataTransfer.files);
                    }}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 10,
                      padding: isMobile ? "32px 16px" : "44px 20px",
                      borderRadius: 14,
                      border: `1.5px dashed ${dragOver || multiSources.length > 0 ? ACCENT_BORDER : c.border}`,
                      background: dragOver ? ACCENT_TINT : multiSources.length > 0 ? ACCENT_TINT_SOFT : c.card,
                      cursor: uploading ? "wait" : "pointer",
                      textAlign: "center",
                      transition: "background 0.15s, border-color 0.15s",
                    }}
                  >
                    <svg width="38" height="38" fill="none" stroke={c.accent} strokeWidth="1.6" viewBox="0 0 24 24">
                      <path d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14M4 6h9a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z" />
                      <path d="M8.5 9v6M5.5 12h6" strokeLinecap="round" />
                    </svg>
                    <>
                      <div style={{ fontSize: 14, color: c.text, fontWeight: 600 }}>
                        {t("拖放多个短视频到此处，或点击选择", "Drag multiple short videos here, or click to choose")}
                      </div>
                      <div style={{ fontSize: 11.5, color: c.faint, lineHeight: 1.5 }}>
                        {t(
                          "MP4/MOV/WebM，至少 2 个，合计最大 10GB",
                          "MP4/MOV/WebM, at least 2 videos, 10GB total max",
                        )}
                      </div>
                    </>
                  </label>
                  {(uploading || canResumeUpload) && (
                    <UploadTransferPanel
                      progress={uploadProgress}
                      fileName={uploadedName}
                      uploading={uploading}
                      canResume={canResumeUpload}
                      onResume={resumeUpload}
                      onCancel={() => void cancelUpload()}
                      c={c}
                      t={t}
                    />
                  )}
                </div>
              )}

              {method === "link" && clipMode === "single" && (
                <div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      className="et-input-light"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      onBlur={applyLink}
                      placeholder={t("https://....mp4", "https://....mp4")}
                      style={{ ...inputStyle(c), flex: 1, minWidth: 200 }}
                    />
                    <button onClick={applyLink} style={ghostBtnStyle(c, false)}>
                      {t("确认", "Use link")}
                    </button>
                  </div>
                  {sourceUrl && method === "link" && (
                    <div style={{ marginTop: 8, fontSize: 12, color: c.accent }}>
                      ✓ {t("已设置视频链接", "Video link set")}
                    </div>
                  )}
                  <p style={{ color: c.faint, fontSize: 11.5, marginTop: 8, lineHeight: 1.6 }}>
                    {t(
                      "必须是公开、可直接访问的视频直链（如 .mp4）。YouTube/抖音 页面链接无法识别。",
                      "Must be a public, direct video link (e.g. .mp4). YouTube/social page links won't work.",
                    )}
                  </p>
                </div>
              )}

              {method === "link" && clipMode === "multi" && (
                <div>
                  <textarea
                    className="et-input-light"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder={t(
                      "每行粘贴一个公开视频直链，例如：\nhttps://cdn.example.com/clip-1.mp4\nhttps://cdn.example.com/clip-3.mp4",
                      "Paste one public direct video URL per line, for example:\nhttps://cdn.example.com/clip-1.mp4\nhttps://cdn.example.com/clip-3.mp4",
                    )}
                    style={{ ...inputStyle(c), minHeight: 112, resize: "vertical", lineHeight: 1.6 }}
                  />
                  <div style={{ marginTop: 10, display: "flex", justifyContent: "flex-end" }}>
                    <button onClick={applyMultiLinks} style={ghostBtnStyle(c, false)}>
                      {t("添加链接素材", "Add link sources")}
                    </button>
                  </div>
                  <p style={{ color: c.faint, fontSize: 11.5, marginTop: 8, lineHeight: 1.6 }}>
                    {t(
                      "必须是公开、可直接访问的视频直链（如 .mp4）。可一次粘贴多条，换行或逗号分隔。",
                      "Use public, direct video links (e.g. .mp4). Paste multiple links separated by lines or commas.",
                    )}
                  </p>
                </div>
              )}

              {clipMode === "multi" && (
                <SourceList sources={activeMultiSources} onRemove={removeMultiSource} c={c} t={t} />
              )}

              {/* optional title */}
              <div style={{ marginTop: 18 }}>
                <Label c={c}>{t("标题（可选）", "Title (optional)")}</Label>
                <input
                  className="et-input-light"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={255}
                  placeholder={t("给这次剪辑起个名字…", "Name this clip job…")}
                  style={inputStyle(c)}
                />
              </div>

              <NavRow
                c={c}
                right={{
                  label: t("下一步：设置 →", "Next: Settings →"),
                  onClick: () => goStep(2),
                  disabled: !sourceReady,
                }}
              />
            </div>
          )}

          {/* ─────────── STEP 2 — 设置 ─────────── */}
          {step === 2 && (
            <div>
              <SectionTitle n={2} title={t("剪辑设置", "Clip settings")} c={c} />

              {clipMode === "multi" && (
                <div
                  style={{
                    marginBottom: 18,
                    padding: "12px 16px",
                    borderRadius: 12,
                    background: ACCENT_TINT_SOFT,
                    border: `1px solid ${ACCENT_BORDER}`,
                    color: c.sub,
                    fontSize: 12.5,
                    lineHeight: 1.7,
                  }}
                >
                  {t(
                    `已准备 ${multiSources.length} 个短视频素材。继续设置发布平台、时长和字幕，AI 会据此生成混剪短片。`,
                    `${multiSources.length} short-video sources are ready. Choose the platform, length, and captions to guide your remix clips.`,
                  )}
                </div>
              )}

              {/* clip length — single select */}
              <Label c={c}>{t("片段时长", "Clip length")}</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {DURATION_OPTIONS.map((opt) => {
                  const on = duration === opt.id;
                  return (
                    <Chip
                      key={opt.id}
                      active={on}
                      c={c}
                      onClick={() => setDuration(opt.id)}
                    >
                      {t(opt.zh, opt.en)}
                    </Chip>
                  );
                })}
              </div>

              <div style={{ height: 22 }} />

              <Label c={c}>{t("最多生成几个爆款短视频", "Maximum viral clips")}</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {CLIP_COUNT_OPTIONS.map((count) => (
                  <Chip
                    key={count}
                    active={clipCount === count}
                    c={c}
                    onClick={() => setClipCount(count)}
                  >
                    {t(`${count} 个`, `${count}`)}
                  </Chip>
                ))}
              </div>
              <p style={{ margin: "8px 0 0", color: c.faint, fontSize: 11.5, lineHeight: 1.6 }}>
                {t(
                  "AI 会尽量按所选数量生成，最终数量取决于视频里可识别的高光片段。",
                  "AI will aim for this amount; the final count depends on usable highlights in the video.",
                )}
              </p>

              <div style={{ height: 22 }} />

              {/* publish platform — single select; each maps to a fixed ratio */}
              <Label c={c}>{t("发布平台", "Publish platform")}</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {PLATFORM_OPTIONS.map((opt) => {
                  const on = platform === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setPlatform(opt.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "9px 14px",
                        borderRadius: 10,
                        border: `1px solid ${on ? ACCENT_BORDER : c.border}`,
                        background: on ? ACCENT_TINT : c.card,
                        color: on ? c.accent : c.sub,
                        fontSize: 13,
                        cursor: "pointer",
                        fontFamily: FONT,
                      }}
                    >
                      <RatioIcon kind={opt.ratio} color={on ? c.accent : c.sub} />
                      <span>{t(opt.zh, opt.en)}</span>
                      <span style={{ fontSize: 11, color: on ? c.accent : c.faint }}>
                        {RATIO_LABEL[opt.ratio]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div style={{ height: 22 }} />

              <Label c={c}>{t("片段转场", "Clip transitions")}</Label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {TRANSITION_STYLES.map((opt) => (
                  <Chip
                    key={opt.id}
                    active={transitionStyle === opt.id}
                    c={c}
                    onClick={() => setTransitionStyle(opt.id)}
                  >
                    {t(opt.zh, opt.en)}
                  </Chip>
                ))}
              </div>
              <p style={{ margin: "8px 0 0", color: c.faint, fontSize: 11.5, lineHeight: 1.6 }}>
                {transitionStyle === "classic"
                  ? t("默认推荐：经典叠化与轻黑场，观感更稳，不容易突兀。", "Recommended: classic dissolves with soft fade-to-black for smoother cuts.")
                  : transitionStyle === "slide"
                    ? t("更偏短视频常见的平滑滑动切换，适合节奏更强的混剪。", "Uses smooth slide transitions for a punchier short-video rhythm.")
                    : t("模拟轻微运镜感的顺滑切换，适合讲解和镜头变化更明显的内容。", "Adds gentle camera-style motion transitions for presenter-led edits.")}
              </p>

              <div style={{ height: 22 }} />

              {/* captions */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <Label c={c} noMargin>{t("烧录字幕", "Burn-in captions")}</Label>
                <Toggle on={captions} onChange={setCaptions} c={c} />
              </div>
              {captions && (
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  {CAPTION_STYLES.map((opt) => (
                    <Chip
                      key={opt.id}
                      active={captionStyle === opt.id}
                      c={c}
                      onClick={() => setCaptionStyle(opt.id)}
                    >
                      {t(opt.zh, opt.en)}
                    </Chip>
                  ))}
                </div>
              )}

              <div style={{ height: 22 }} />

              {/* language */}
              <Label c={c}>{t("视频语言", "Spoken language")}</Label>
              <select
                className="et-input-light"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                style={{
                  ...inputStyle(c),
                  cursor: "pointer",
                  maxWidth: 240,
                }}
              >
                <option value="" style={{ background: "#FFFFFF", color: "#111827" }}>
                  {t("自动检测", "Auto-detect")}
                </option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} style={{ background: "#FFFFFF", color: "#111827" }}>
                    {t(l.zh, l.en)}
                  </option>
                ))}
              </select>

              <div style={{ height: 22 }} />

              {/* editorial prompt */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Label c={c} noMargin>{t("创意提示（可选）", "Editorial prompt (optional)")}</Label>
                <span style={{ fontSize: 11, color: c.faint }}>{editorial.length}/500</span>
              </div>
              <textarea
                className="et-input-light"
                value={editorial}
                onChange={(e) => setEditorial(e.target.value.slice(0, 500))}
                placeholder={t(
                  "告诉 AI 重点关注哪些片段，例如：突出产品卖点、保留高能反转…",
                  "Tell the AI which moments to focus on…",
                )}
                style={{ ...inputStyle(c), height: 96, resize: "vertical", lineHeight: 1.6, marginTop: 8 }}
              />

              {/* cost */}
              <div
                style={{
                  marginTop: 20,
                  padding: "12px 16px",
                  borderRadius: 12,
                  background: ACCENT_TINT_SOFT,
                  border: `1px solid ${ACCENT_BORDER}`,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 14, color: c.accent }}>✦</span>
                <span style={{ fontSize: 13.5, color: c.text, fontWeight: 600 }}>
                  {t(`本次消耗 ${CLIP_COST} 算力`, `Costs ${CLIP_COST} credits`)}
                </span>
              </div>

              <NavRow
                c={c}
                left={{ label: t("← 上一步", "← Back"), onClick: () => goStep(1) }}
                right={{
                  label: t("开始生成 →", "Generate →"),
                  onClick: startJob,
                  disabled: !duration || !sourceReady,
                }}
              />

              {/* insufficient credits inline */}
              {insufficient && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "14px 16px",
                    borderRadius: 12,
                    background: c.dangerTint,
                    border: `1px solid ${c.danger}`,
                    fontSize: 13,
                    lineHeight: 1.7,
                    color: c.text,
                  }}
                >
                  <div style={{ fontWeight: 700, color: c.danger, marginBottom: 4 }}>
                    {t("算力不足", "Not enough credits")}
                  </div>
                  {t(
                    `本次需 ${insufficient.needed} 算力，当前余额 ${insufficient.balance}。请点击左侧 ✦ 充值后再试。`,
                    `This job needs ${insufficient.needed} credits; your balance is ${insufficient.balance}. Top up via the ✦ wallet in the sidebar and try again.`,
                  )}
                </div>
              )}
            </div>
          )}

          {/* ─────────── STEP 3 — 生成中 ─────────── */}
          {step === 3 && (
            <div style={{ textAlign: "center", padding: "10px 0" }}>
              <SectionTitle n={3} title={t("生成中", "Generating")} c={c} center />

              <div style={{ maxWidth: 480, margin: "0 auto" }}>
                <div style={{ fontSize: 14, color: c.text, fontWeight: 600, marginBottom: 4 }}>
                  {jobMessage
                    || (jobStatus === "pending"
                      ? t("排队中…", "Queued…")
                      : t("AI 正在剪辑你的视频…", "AI is cutting your clips…"))}
                </div>
                <div style={{ fontSize: 12.5, color: c.sub, marginBottom: 16 }}>
                  {phaseHint(jobPhase, t)
                    || t("通常需要几分钟，请勿关闭页面。", "Usually a few minutes — keep this page open.")}
                </div>

                {/* progress bar */}
                <div
                  style={{
                    height: 10,
                    borderRadius: 999,
                    background: c.card,
                    overflow: "hidden",
                    border: `1px solid ${c.border}`,
                    position: "relative",
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(4, Math.min(100, progress))}%`,
                      height: "100%",
                      background: c.accent,
                      borderRadius: 999,
                      transition: "width 0.4s ease",
                    }}
                  />
                </div>
                <div style={{ fontSize: 12, color: c.faint, marginTop: 8 }}>
                  {Math.round(progress)}% · {phaseLabel(jobPhase, jobStatus, t)}
                </div>
              </div>

              {/* partial results as they arrive */}
              {completedClips.length > 0 && (
                <div style={{ marginTop: 26 }}>
                  <div style={{ fontSize: 12.5, color: c.sub, marginBottom: 12 }}>
                    {t(`已生成 ${completedClips.length} 个片段`, `${completedClips.length} clips ready`)}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                      justifyContent: "center",
                    }}
                  >
                    {completedClips.slice(0, 6).map((cl) => (
                      <div
                        key={cl.id}
                        style={{
                          width: 64,
                          height: 64,
                          borderRadius: 8,
                          overflow: "hidden",
                          border: `1px solid ${c.border}`,
                          background: c.card,
                        }}
                      >
                        {cl.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={cl.thumbnailUrl}
                            alt={cl.title}
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(jobStatus === "failed" || jobStatus === "cancelled") && (
                <div style={{ marginTop: 22 }}>
                  <button onClick={retryJob} style={ghostBtnStyle(c, false)}>
                    {t("重试", "Retry")}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ─────────── STEP 4 — 完成 ─────────── */}
          {step === 4 && (
            <div>
              <SectionTitle n={4} title={t("完成 🎉", "Done 🎉")} c={c} />
              <p style={{ color: c.sub, fontSize: 13, marginTop: -8, marginBottom: 18, lineHeight: 1.6 }}>
                {t(
                  `共 ${sortedClips.length} 个片段，已按爆款指数排序，并自动保存到「我的资产」。`,
                  `${sortedClips.length} clips, ranked by virality and auto-saved to My Assets.`,
                )}
              </p>

              {sortedClips.length === 0 ? (
                <div style={{ color: c.faint, fontSize: 13, padding: "30px 0", textAlign: "center" }}>
                  {t("没有可用的片段。", "No clips were produced.")}
                </div>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isMobile
                      ? "repeat(auto-fill, minmax(150px, 1fr))"
                      : "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: 16,
                  }}
                >
                  {sortedClips.map((cl) => (
                    <ClipCard
                      key={cl.id}
                      clip={cl}
                      c={c}
                      t={t}
                      playing={playingId === cl.id}
                      onPlay={() => setPlayingId(cl.id)}
                      onDownload={downloadVideo}
                      downloading={downloadingUrl === cl.videoUrl}
                    />
                  ))}
                </div>
              )}

              <div style={{ marginTop: 26, display: "flex", justifyContent: "center" }}>
                <button onClick={resetAll} style={primaryBtnStyle(c, false)}>
                  {t("再剪一个", "New job")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── option data ──────────────────────────────────────────────────────────────
const DURATION_OPTIONS: { id: DurationType; zh: string; en: string }[] = [
  { id: "30", zh: "30 秒", en: "30s" },
  { id: "60", zh: "60 秒", en: "60s" },
  { id: "180", zh: "180 秒", en: "180s" },
  { id: "long", zh: "长视频", en: "Long" },
];

const CLIP_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10] as const;

function durationTypesForClipCount(duration: DurationType, clipCount: number): DurationType[] {
  if (clipCount >= 6) return Array.from(new Set<DurationType>(["30", duration]));
  if (clipCount >= 3) return Array.from(new Set<DurationType>([duration, "30", "60"])).slice(0, 4);
  return Array.from(new Set<DurationType>([duration, "60", "180"])).slice(0, 4);
}

// Short ratio label shown on each platform pill.
const RATIO_LABEL: Record<AspectRatio, string> = {
  portrait: "9:16",
  landscape: "16:9",
  square: "1:1",
};

// Publish-platform presets — SOCIAL MEDIA only (no e-commerce). Each platform is
// hardcoded to its native video aspect ratio (HeyGen supports portrait/landscape/
// square). Selecting a platform sets the output ratio.
const PLATFORM_OPTIONS: { id: string; zh: string; en: string; ratio: AspectRatio }[] = [
  { id: "douyin", zh: "抖音", en: "Douyin", ratio: "portrait" },
  { id: "xiaohongshu", zh: "小红书", en: "Xiaohongshu", ratio: "portrait" },
  { id: "kuaishou", zh: "快手", en: "Kuaishou", ratio: "portrait" },
  { id: "shipinhao", zh: "视频号", en: "WeChat Channels", ratio: "portrait" },
  { id: "tiktok", zh: "TikTok", en: "TikTok", ratio: "portrait" },
  { id: "reels", zh: "Instagram Reels", en: "Instagram Reels", ratio: "portrait" },
  { id: "shorts", zh: "YouTube Shorts", en: "YouTube Shorts", ratio: "portrait" },
  { id: "youtube", zh: "YouTube", en: "YouTube", ratio: "landscape" },
  { id: "bilibili", zh: "B 站", en: "Bilibili", ratio: "landscape" },
  { id: "ig_post", zh: "Instagram 帖子", en: "Instagram Post", ratio: "square" },
];

const CAPTION_STYLES: { id: CaptionStyle; zh: string; en: string }[] = [
  { id: "classic", zh: "经典", en: "Classic" },
  { id: "bold", zh: "加粗", en: "Bold" },
];

const TRANSITION_STYLES: { id: TransitionStyle; zh: string; en: string }[] = [
  { id: "classic", zh: "经典叠化", en: "Classic dissolve" },
  { id: "slide", zh: "幻灯片", en: "Slide" },
  { id: "camera", zh: "运镜", en: "Camera motion" },
];

const LANGUAGES: { code: string; zh: string; en: string }[] = [
  { code: "en", zh: "英语", en: "English" },
  { code: "zh", zh: "中文", en: "Chinese" },
  { code: "es", zh: "西班牙语", en: "Spanish" },
  { code: "ja", zh: "日语", en: "Japanese" },
  { code: "ko", zh: "韩语", en: "Korean" },
  { code: "fr", zh: "法语", en: "French" },
  { code: "de", zh: "德语", en: "German" },
  { code: "pt", zh: "葡萄牙语", en: "Portuguese" },
];

function statusLabel(s: JobStatus, t: (zh: string, en: string) => string): string {
  switch (s) {
    case "pending":
      return t("排队中", "Queued");
    case "running":
      return t("处理中", "Processing");
    case "completed":
      return t("已完成", "Completed");
    case "failed":
      return t("失败", "Failed");
    case "cancelled":
      return t("已取消", "Cancelled");
    default:
      return s;
  }
}

function phaseLabel(phase: string, status: JobStatus, t: (zh: string, en: string) => string): string {
  switch (phase) {
    case "queued":
      return t("排队中", "Queued");
    case "analyzing":
      return t("解析视频", "Analyzing");
    case "screenwriting":
      return t("AI 编剧策划", "AI screenwriting");
    case "selecting":
      return t("筛选高光", "Selecting highlights");
    case "reviewing":
      return t("审片排镜", "Reviewing cut order");
    case "rendering":
      return t("渲染视频", "Rendering");
    case "uploading":
      return t("上传结果", "Uploading");
    case "completed":
      return t("已完成", "Completed");
    case "failed":
      return t("失败", "Failed");
    default:
      return statusLabel(status, t);
  }
}

function phaseHint(phase: string, t: (zh: string, en: string) => string): string {
  switch (phase) {
    case "analyzing":
      return t("正在识别语音、镜头变化和产品讲解内容。", "Detecting speech, scene changes, and product moments.");
    case "screenwriting":
      return t("AI 编剧正在按钩子、卖点、证明和 CTA 规划脚本。", "The AI screenwriter is planning hook, selling points, proof, and CTA.");
    case "selecting":
      return t("正在按脚本挑选更完整的高光片段，避免句子被切断。", "Selecting complete highlight moments and avoiding mid-sentence cuts.");
    case "reviewing":
      return t("AI 正在复核片段顺序和转场衔接。", "AI is reviewing clip order and transitions.");
    case "rendering":
      return t("正在渲染成片并拼接转场。", "Rendering the final clips and transitions.");
    case "uploading":
      return t("正在上传生成结果，马上就好。", "Uploading the results — almost done.");
    default:
      return "";
  }
}

// ── color map derived from tokens (no new colors) ────────────────────────────
interface Colors {
  bg: string;
  panel: string;
  card: string;
  accent: string;
  text: string;
  sub: string;
  faint: string;
  border: string;
  danger: string;
  dangerTint: string;
}

function makeColors(tokens: ThemeTokens): Colors {
  return {
    bg: tokens.bg,
    panel: tokens.card,
    card: tokens.inset,
    accent: tokens.accent,
    text: tokens.text,
    sub: tokens.textAlpha(0.7),
    faint: tokens.textAlpha(0.45),
    border: tokens.border,
    danger: tokens.danger,
    dangerTint: "rgba(255,107,107,0.12)",
  };
}

// ── presentational helpers ───────────────────────────────────────────────────
function Stepper({
  step,
  maxStep,
  onJump,
  isMobile,
  c,
  t,
}: {
  step: number;
  maxStep: number;
  onJump: (n: number) => void;
  isMobile: boolean;
  c: Colors;
  t: (zh: string, en: string) => string;
}) {
  const steps = [
    { n: 1, label: t("来源", "Source") },
    { n: 2, label: t("设置", "Settings") },
    { n: 3, label: t("生成", "Generate") },
    { n: 4, label: t("完成", "Done") },
  ];
  return (
    <div style={{ display: "flex", alignItems: "center", marginTop: 4, gap: isMobile ? 2 : 6 }}>
      {steps.map((s, i) => {
        const active = s.n === step;
        const reached = s.n <= maxStep;
        return (
          <div key={s.n} style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : "0 0 auto" }}>
            <button
              onClick={() => reached && onJump(s.n)}
              disabled={!reached}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: "none",
                cursor: reached ? "pointer" : "default",
                padding: 0,
                fontFamily: FONT,
              }}
            >
              <span
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: active ? c.accent : reached ? ACCENT_TINT : c.card,
                  color: active ? "#fff" : reached ? c.accent : c.faint,
                  border: `1px solid ${active || reached ? ACCENT_BORDER : c.border}`,
                  flexShrink: 0,
                }}
              >
                {s.n}
              </span>
              {!isMobile && (
                <span style={{ fontSize: 13, color: active ? c.text : reached ? c.sub : c.faint, fontWeight: active ? 700 : 400 }}>
                  {s.label}
                </span>
              )}
            </button>
            {i < steps.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 1,
                  margin: isMobile ? "0 3px" : "0 8px",
                  background: s.n < maxStep ? c.accent : c.border,
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function SectionTitle({ n, title, c, center }: { n: number; title: string; c: Colors; center?: boolean }) {
  return (
    <h2
      style={{
        fontSize: 18,
        fontWeight: 700,
        margin: "0 0 18px",
        textAlign: center ? "center" : "left",
      }}
    >
      <span style={{ color: c.accent, marginRight: 8 }}>{`0${n}`}</span>
      {title}
    </h2>
  );
}

function Label({ children, c, noMargin }: { children: React.ReactNode; c: Colors; noMargin?: boolean }) {
  return (
    <div style={{ fontSize: 13, color: c.sub, marginBottom: noMargin ? 0 : 8, fontWeight: 600 }}>
      {children}
    </div>
  );
}

function SourceList({
  sources,
  onRemove,
  c,
  t,
}: {
  sources: MultiSource[];
  onRemove: (id: string) => void;
  c: Colors;
  t: (zh: string, en: string) => string;
}) {
  if (sources.length === 0) {
    return (
      <div style={{ marginTop: 14, fontSize: 12.5, color: c.faint, lineHeight: 1.6 }}>
        {t("还没有添加素材。多短视频混剪至少需要 2 个短视频。", "No sources yet. Multi-short remix needs at least 2 videos.")}
      </div>
    );
  }

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
        <Label c={c} noMargin>
          {t(`已添加素材（${sources.length}）`, `Sources added (${sources.length})`)}
        </Label>
        <span style={{ fontSize: 11.5, color: sources.length >= 2 ? c.accent : c.faint }}>
          {sources.length >= 2
            ? t("可以进入下一步", "Ready for next step")
            : t("至少还需 1 个素材", "Add at least 1 more source")}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {sources.map((source, index) => (
          <div
            key={source.id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 10,
              background: c.card,
              border: `1px solid ${c.border}`,
            }}
          >
            <span style={{ color: c.accent, fontSize: 12, fontWeight: 800, width: 22 }}>
              {index + 1}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  color: c.text,
                  fontSize: 13,
                  fontWeight: 600,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {source.name}
              </div>
              <div
                style={{
                  color: c.faint,
                  fontSize: 11,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  marginTop: 2,
                }}
              >
                {source.kind === "upload"
                  ? t("私有上传已就绪", "Private upload ready")
                  : `${t("链接素材", "Link source")} · ${source.url || ""}`}
              </div>
            </div>
            <button
              onClick={() => onRemove(source.id)}
              style={{
                border: `1px solid ${c.border}`,
                background: "transparent",
                color: c.sub,
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 12,
                fontFamily: FONT,
                cursor: "pointer",
              }}
            >
              {t("移除", "Remove")}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function UploadTransferPanel({
  progress,
  fileName,
  uploading,
  canResume,
  onResume,
  onCancel,
  c,
  t,
}: {
  progress: ClipMultipartUploadProgress | null;
  fileName: string;
  uploading: boolean;
  canResume: boolean;
  onResume: () => void;
  onCancel: () => void;
  c: Colors;
  t: (zh: string, en: string) => string;
}) {
  const uploadedBytes = progress?.uploadedBytes || 0;
  const totalBytes = progress?.totalBytes || 0;
  const bytesPerSecond = progress?.bytesPerSecond || 0;
  const partNumber = progress?.partNumber || 0;
  const partCount = progress?.partCount || 0;
  const percent = totalBytes > 0 ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 0;

  return (
    <div
      style={{
        marginTop: 12,
        padding: "12px 14px",
        borderRadius: 12,
        border: `1px solid ${ACCENT_BORDER}`,
        background: ACCENT_TINT_SOFT,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: c.text, fontWeight: 700, fontSize: 13 }}>
            {uploading ? t("正在上传", "Uploading") : t("上传已中断", "Upload interrupted")}
            {fileName ? ` · ${fileName}` : ""}
          </div>
          <div style={{ color: c.sub, fontSize: 11.5, marginTop: 4 }}>
            {formatTransferBytes(uploadedBytes)} / {formatTransferBytes(totalBytes)}
            {bytesPerSecond > 0 ? ` · ${formatTransferBytes(bytesPerSecond)}/s` : ""}
            {partCount > 0 ? ` · ${t("分片", "part")} ${partNumber}/${partCount}` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {canResume && !uploading && (
            <button type="button" onClick={onResume} style={ghostBtnStyle(c, false)}>
              {t("继续上传", "Resume upload")}
            </button>
          )}
          <button type="button" onClick={onCancel} style={ghostBtnStyle(c, false)}>
            {t("取消上传", "Cancel upload")}
          </button>
        </div>
      </div>
      <div
        style={{
          marginTop: 10,
          height: 6,
          borderRadius: 999,
          background: c.card,
          overflow: "hidden",
          border: `1px solid ${c.border}`,
        }}
      >
        <div
          style={{
            width: `${percent}%`,
            height: "100%",
            background: c.accent,
            transition: "width 0.15s linear",
          }}
        />
      </div>
      {!uploading && canResume && (
        <div style={{ color: c.faint, fontSize: 11, marginTop: 8 }}>
          {t(
            "也可以重新选择同一文件，系统会读取浏览器中保存的分片继续上传。",
            "You can also reselect the same file; saved browser parts will be resumed.",
          )}
        </div>
      )}
    </div>
  );
}

function inputStyle(c: Colors): React.CSSProperties {
  return {
    width: "100%",
    padding: "11px 14px",
    background: "#FFFFFF",
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    color: "#111827",
    fontSize: 14,
    fontFamily: FONT,
    outline: "none",
    boxSizing: "border-box",
  };
}

function SegBtn({
  active,
  onClick,
  c,
  children,
}: {
  active: boolean;
  onClick: () => void;
  c: Colors;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "9px 18px",
        borderRadius: 10,
        border: `1px solid ${active ? ACCENT_BORDER : c.border}`,
        background: active ? ACCENT_TINT : "transparent",
        color: active ? c.accent : c.sub,
        fontSize: 13.5,
        fontWeight: active ? 700 : 500,
        cursor: "pointer",
        fontFamily: FONT,
      }}
    >
      {children}
    </button>
  );
}

function Chip({
  active,
  onClick,
  c,
  children,
}: {
  active: boolean;
  onClick: () => void;
  c: Colors;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "8px 16px",
        borderRadius: 999,
        border: `1px solid ${active ? ACCENT_BORDER : c.border}`,
        background: active ? ACCENT_TINT : c.card,
        color: active ? c.accent : c.sub,
        fontSize: 13,
        fontWeight: active ? 700 : 500,
        cursor: "pointer",
        fontFamily: FONT,
      }}
    >
      {children}
    </button>
  );
}

function Toggle({ on, onChange, c }: { on: boolean; onChange: (v: boolean) => void; c: Colors }) {
  return (
    <button
      onClick={() => onChange(!on)}
      aria-pressed={on}
      style={{
        width: 46,
        height: 26,
        borderRadius: 999,
        border: `1px solid ${on ? ACCENT_BORDER : c.border}`,
        background: on ? c.accent : c.card,
        position: "relative",
        cursor: "pointer",
        padding: 0,
        transition: "background 0.15s",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: on ? 22 : 2,
          width: 20,
          height: 20,
          borderRadius: "50%",
          background: "#fff",
          transition: "left 0.15s",
        }}
      />
    </button>
  );
}

function RatioIcon({ kind, color }: { kind: AspectRatio; color: string }) {
  const dims =
    kind === "portrait"
      ? { w: 12, h: 18 }
      : kind === "landscape"
        ? { w: 18, h: 11 }
        : { w: 15, h: 15 };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <rect
        x={(24 - dims.w) / 2}
        y={(24 - dims.h) / 2}
        width={dims.w}
        height={dims.h}
        rx="2"
        stroke={color}
        strokeWidth="1.7"
      />
    </svg>
  );
}

function NavRow({
  left,
  right,
  c,
}: {
  left?: { label: string; onClick: () => void };
  right?: { label: string; onClick: () => void; disabled?: boolean };
  c: Colors;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 28, gap: 12 }}>
      <div>
        {left && (
          <button onClick={left.onClick} style={ghostBtnStyle(c, false)}>
            {left.label}
          </button>
        )}
      </div>
      <div>
        {right && (
          <button onClick={right.onClick} disabled={right.disabled} style={primaryBtnStyle(c, !!right.disabled)}>
            {right.label}
          </button>
        )}
      </div>
    </div>
  );
}

function primaryBtnStyle(c: Colors, disabled: boolean): React.CSSProperties {
  return {
    padding: "11px 24px",
    background: c.accent,
    border: "none",
    borderRadius: 10,
    color: "#fff",
    fontSize: 14,
    fontWeight: 700,
    cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: FONT,
    opacity: disabled ? 0.5 : 1,
  };
}

function ghostBtnStyle(c: Colors, disabled: boolean): React.CSSProperties {
  return {
    padding: "10px 18px",
    background: "transparent",
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    color: disabled ? c.faint : c.text,
    fontSize: 13,
    cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: FONT,
    opacity: disabled ? 0.6 : 1,
  };
}

// 多平台目标尺寸（仅前端展示用；真正的转码在 /api/clip-reframe 的 ffmpeg）。
// 每个比例标注它覆盖的社媒平台：中文用户看到国内平台，英文用户看到国际平台。
type ClipRatioKey = "9:16" | "3:4" | "1:1" | "16:9";
const RATIO_META: { ratio: ClipRatioKey; dims: string; zh: string; en: string }[] = [
  { ratio: "9:16", dims: "1080×1920", zh: "抖音 · 快手 · 视频号", en: "TikTok · Reels · Shorts" },
  { ratio: "3:4", dims: "1080×1440", zh: "小红书", en: "小红书 RED" },
  { ratio: "1:1", dims: "1080×1080", zh: "小红书 · 微博", en: "Feed · Weibo" },
  { ratio: "16:9", dims: "1920×1080", zh: "B站 · 微博", en: "YouTube · Bilibili" },
];
function nativeRatioKey(a: AspectRatio): ClipRatioKey {
  return a === "portrait" ? "9:16" : a === "landscape" ? "16:9" : "1:1";
}

function ClipCard({
  clip,
  c,
  t,
  playing,
  onPlay,
  onDownload,
  downloading,
}: {
  clip: ClipResult;
  c: Colors;
  t: (zh: string, en: string) => string;
  playing: boolean;
  onPlay: () => void;
  onDownload: (videoUrl: string, filename?: string) => Promise<void>;
  downloading: boolean;
}) {
  const aspectZh =
    clip.aspectRatio === "portrait" ? "竖屏" : clip.aspectRatio === "landscape" ? "横屏" : "方形";
  const aspectEn =
    clip.aspectRatio === "portrait" ? "Portrait" : clip.aspectRatio === "landscape" ? "Landscape" : "Square";

  // ── 多平台尺寸改版（本地 ffmpeg，见 /api/clip-reframe）─────────────────────
  const nativeRatio = nativeRatioKey(clip.aspectRatio);
  const otherRatios = RATIO_META.filter((m) => m.ratio !== nativeRatio);
  const [reframing, setReframing] = useState(false);
  const [reframeErr, setReframeErr] = useState(false);
  const [sizes, setSizes] = useState<Partial<Record<ClipRatioKey, string>>>({});
  const [reframed, setReframed] = useState(false);

  async function generateSizes() {
    setReframing(true);
    setReframeErr(false);
    try {
      const res = await fetch("/api/clip-reframe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ videoUrl: clip.videoUrl, ratios: otherRatios.map((m) => m.ratio) }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { outputs?: { ratio: ClipRatioKey; url: string }[] };
      const map: Partial<Record<ClipRatioKey, string>> = {};
      for (const o of data.outputs || []) map[o.ratio] = o.url;
      setSizes(map);
      setReframed(true);
    } catch {
      setReframeErr(true);
    } finally {
      setReframing(false);
    }
  }
  return (
    <div
      style={{
        background: c.card,
        border: `1px solid ${c.border}`,
        borderRadius: 14,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* media */}
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: clip.aspectRatio === "portrait" ? "9 / 16" : clip.aspectRatio === "landscape" ? "16 / 9" : "1 / 1",
          background: "#000",
        }}
      >
        {playing ? (
          <video
            src={clip.videoUrl}
            controls
            autoPlay
            playsInline
            style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000" }}
          />
        ) : (
          <button
            onClick={onPlay}
            aria-label={t("播放预览", "Play preview")}
            style={{
              position: "absolute",
              inset: 0,
              border: "none",
              padding: 0,
              cursor: "pointer",
              background: "#000",
            }}
          >
            {clip.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={clip.thumbnailUrl}
                alt={clip.title}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : null}
            <span
              style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                transform: "translate(-50%,-50%)",
                width: 46,
                height: 46,
                borderRadius: "50%",
                background: "rgba(0,0,0,0.5)",
                border: "1px solid rgba(255,255,255,0.6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff">
                <polygon points="8,5 19,12 8,19" />
              </svg>
            </span>
            {/* virality badge */}
            <span
              style={{
                position: "absolute",
                top: 8,
                left: 8,
                padding: "3px 8px",
                borderRadius: 999,
                background: viralityBg(clip.viralityScore),
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: 3,
              }}
            >
              🔥 {clip.viralityScore}
            </span>
          </button>
        )}
      </div>

      {/* meta */}
      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: c.text,
            lineHeight: 1.45,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {clip.title || t("未命名片段", "Untitled clip")}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <MetaChip c={c}>{clip.durationSeconds}s</MetaChip>
          <MetaChip c={c}>{t(aspectZh, aspectEn)}</MetaChip>
        </div>
        <button
          type="button"
          onClick={() => onDownload(clip.videoUrl, `${clip.title || "clip"}-${nativeRatio}.mp4`)}
          disabled={downloading}
          style={{
            marginTop: "auto",
            textAlign: "center",
            padding: "9px 0",
            borderRadius: 9,
            border: `1px solid ${ACCENT_BORDER}`,
            background: ACCENT_TINT,
            color: c.accent,
            fontSize: 13,
            fontWeight: 700,
            fontFamily: FONT,
            cursor: downloading ? "default" : "pointer",
            opacity: downloading ? 0.7 : 1,
          }}
        >
          {downloading
            ? t("下载中…", "Downloading…")
            : t(`下载 ${nativeRatio}（原始）`, `Download ${nativeRatio} (native)`)}
        </button>

        {/* 多平台尺寸：一次生成其余比例，供不同社媒平台使用 */}
        {!reframed ? (
          <button
            onClick={generateSizes}
            disabled={reframing}
            style={{
              textAlign: "center",
              padding: "8px 0",
              borderRadius: 9,
              border: `1px solid ${c.border}`,
              background: "transparent",
              color: reframing ? c.text : c.text,
              opacity: reframing ? 0.6 : 1,
              fontSize: 12,
              fontWeight: 600,
              fontFamily: FONT,
              cursor: reframing ? "default" : "pointer",
            }}
          >
            {reframing ? t("生成中…", "Generating…") : t("生成其他平台尺寸", "Make other platform sizes")}
          </button>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {otherRatios.map((m) => {
              const url = sizes[m.ratio];
              return url ? (
                <button
                  type="button"
                  key={m.ratio}
                  onClick={() => onDownload(url, `${clip.title || "clip"}-${m.ratio}.mp4`)}
                  disabled={downloading}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "7px 10px",
                    borderRadius: 8,
                    border: `1px solid ${c.border}`,
                    background: "transparent",
                    color: c.text,
                    fontSize: 12,
                    fontWeight: 600,
                    fontFamily: FONT,
                    cursor: downloading ? "default" : "pointer",
                    opacity: downloading ? 0.7 : 1,
                  }}
                >
                  <span>
                    {m.ratio} · {t(m.zh, m.en)}
                  </span>
                  <span style={{ fontSize: 10, opacity: 0.5, fontWeight: 500 }}>beta</span>
                </button>
              ) : (
                <div
                  key={m.ratio}
                  style={{
                    padding: "7px 10px",
                    borderRadius: 8,
                    border: `1px dashed ${c.border}`,
                    color: c.text,
                    opacity: 0.4,
                    fontSize: 12,
                    fontFamily: FONT,
                  }}
                >
                  {m.ratio} · {t("生成失败", "failed")}
                </div>
              );
            })}
          </div>
        )}
        {reframeErr && (
          <div style={{ fontSize: 11, color: "#ff6b6b", fontFamily: FONT }}>
            {t("生成失败，请重试", "Failed — please retry")}
          </div>
        )}
      </div>
    </div>
  );
}

function MetaChip({ children, c }: { children: React.ReactNode; c: Colors }) {
  return (
    <span
      style={{
        padding: "3px 9px",
        borderRadius: 999,
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.sub,
        fontSize: 11,
        fontWeight: 600,
      }}
    >
      {children}
    </span>
  );
}

// 爆款分越高紫色越实（不引入新色相，仅调透明度）。
function viralityBg(score: number): string {
  if (score >= 80) return "rgba(107,78,255,0.92)";
  if (score >= 60) return "rgba(107,78,255,0.72)";
  return "rgba(107,78,255,0.5)";
}

function BusyOverlay({ msg, c }: { msg: string; c: Colors }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        borderRadius: 16,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 5,
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        style={{
          width: 34,
          height: 34,
          border: `3px solid ${c.border}`,
          borderTopColor: c.accent,
          borderRadius: "50%",
          animation: "clip-spin 0.8s linear infinite",
        }}
      />
      <p style={{ color: c.sub, fontSize: 13, marginTop: 14 }}>{msg}</p>
      <style>{`@keyframes clip-spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
