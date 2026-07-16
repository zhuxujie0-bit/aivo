"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { downloadGeneratedVideo } from "@/lib/generated-media-download";

type Orientation = "video" | "image";
type Stage = "idle" | "uploading" | "ready" | "submitting" | "polling" | "completed" | "failed";

interface UploadedMedia {
  url: string;
  preview: string;
  name: string;
  duration?: number;
}

interface Quote {
  durationSeconds: number;
  billableSeconds: number;
  creditsPerSecond: number;
  cost: number;
  quoteToken: string;
}

interface Job {
  requestId: string;
  model: string;
  assetId?: string;
}

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

async function readVideoDuration(preview: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => resolve(video.duration);
    video.onerror = () => reject(new Error("无法读取视频信息"));
    video.src = preview;
  });
}

async function uploadMedia(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/upload", { method: "POST", body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.url !== "string") {
    throw new Error(data.error || "素材上传失败，请重试");
  }
  return data.url;
}

export default function ViralVideoWorkspace() {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const videoInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [videoMedia, setVideoMedia] = useState<UploadedMedia | null>(null);
  const [imageMedia, setImageMedia] = useState<UploadedMedia | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [orientation, setOrientation] = useState<Orientation>("video");
  const [keepOriginalSound, setKeepOriginalSound] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [uploadTarget, setUploadTarget] = useState<"video" | "image" | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [progress, setProgress] = useState(0);
  const [resultUrl, setResultUrl] = useState("");
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const panel = useMemo<React.CSSProperties>(() => ({
    background: tokens.card,
    border: `1px solid ${tokens.borderAlpha(0.09)}`,
    borderRadius: 20,
    boxShadow: mode === "light" ? "0 18px 50px rgba(53,48,100,0.08)" : "0 18px 50px rgba(0,0,0,0.2)",
  }), [mode, tokens]);

  const busy = stage === "uploading" || stage === "submitting" || stage === "polling";
  const ready = !!videoMedia && !!imageMedia && !!quote && rightsConfirmed && !busy;

  async function handleDownload() {
    if (!resultUrl) return;
    setDownloading(true);
    setError("");
    try {
      await downloadGeneratedVideo({ url: resultUrl, filename: "aivo-viral-video-remake" });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    if (!job || stage !== "polling") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const response = await fetch(
          `/api/video-status?requestId=${encodeURIComponent(job.requestId)}&model=${encodeURIComponent(job.model)}`,
        );
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok) throw new Error(data.error || "任务状态读取失败");
        if (data.status === "COMPLETED" && typeof data.videoUrl === "string") {
          setResultUrl(data.videoUrl);
          setProgress(100);
          setStage("completed");
          return;
        }
        if (data.status === "FAILED") {
          setError(data.error || "生成失败，请重试");
          setStage("failed");
          return;
        }
        setProgress((value) => Math.min(92, Math.max(8, value + 4)));
        timer = setTimeout(poll, 2500);
      } catch (pollError) {
        if (cancelled) return;
        setError(pollError instanceof Error ? pollError.message : "任务状态读取失败");
        setStage("failed");
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [job, stage]);

  async function requestQuote(videoUrl: string) {
    const response = await fetch("/api/ai-tool/viral-video/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "参考视频无法报价");
    setQuote(data as Quote);
  }

  async function handleVideo(file: File | undefined) {
    if (!file) return;
    setError("");
    setQuote(null);
    setResultUrl("");
    if (!file.type.startsWith("video/")) {
      setError("请选择视频文件");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setError("参考视频不能超过 100MB");
      return;
    }

    const preview = URL.createObjectURL(file);
    setStage("uploading");
    setUploadTarget("video");
    try {
      const duration = await readVideoDuration(preview);
      if (!Number.isFinite(duration) || duration < 3 || duration > 30) {
        throw new Error("参考视频时长必须为 3-30 秒");
      }
      const url = await uploadMedia(file);
      setVideoMedia({ url, preview, name: file.name, duration });
      await requestQuote(url);
      setStage(imageMedia ? "ready" : "idle");
    } catch (uploadError) {
      setVideoMedia(null);
      setError(uploadError instanceof Error ? uploadError.message : "参考视频上传失败");
      setStage("failed");
    } finally {
      setUploadTarget(null);
    }
  }

  async function handleImage(file: File | undefined) {
    if (!file) return;
    setError("");
    setResultUrl("");
    if (!file.type.startsWith("image/")) {
      setError("请选择人物图片");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("人物图片不能超过 25MB");
      return;
    }

    const preview = URL.createObjectURL(file);
    setStage("uploading");
    setUploadTarget("image");
    try {
      const url = await uploadMedia(file);
      setImageMedia({ url, preview, name: file.name });
      setStage(videoMedia && quote ? "ready" : "idle");
    } catch (uploadError) {
      setImageMedia(null);
      setError(uploadError instanceof Error ? uploadError.message : "人物图片上传失败");
      setStage("failed");
    } finally {
      setUploadTarget(null);
    }
  }

  async function submit() {
    if (!ready || !videoMedia || !imageMedia || !quote) return;
    setError("");
    setResultUrl("");
    setProgress(4);
    setStage("submitting");
    try {
      const response = await fetch("/api/ai-tool/viral-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoUrl: videoMedia.url,
          imageUrl: imageMedia.url,
          orientation,
          keepOriginalSound,
          prompt,
          quoteToken: quote.quoteToken,
          submissionId: crypto.randomUUID(),
          rightsConfirmed,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 409) setQuote(null);
        throw new Error(data.error || "任务提交失败，请重试");
      }
      setJob({ requestId: data.requestId, model: data.model, assetId: data.assetId });
      setStage("polling");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "任务提交失败");
      setStage("failed");
    }
  }

  function resetResult() {
    setJob(null);
    setResultUrl("");
    setProgress(0);
    setError("");
    setStage(videoMedia && imageMedia && quote ? "ready" : "idle");
  }

  const uploadCard = (
    kind: "video" | "image",
    title: string,
    subtitle: string,
    media: UploadedMedia | null,
  ) => {
    const loading = uploadTarget === kind;
    return (
      <button
        type="button"
        onClick={() => (kind === "video" ? videoInputRef : imageInputRef).current?.click()}
        disabled={busy}
        style={{
          minHeight: 178,
          padding: 0,
          borderRadius: 16,
          border: `1px dashed ${media ? "var(--et-accent)" : tokens.borderAlpha(0.18)}`,
          background: media ? "var(--et-control-selected-bg)" : tokens.textAlpha(0.025),
          color: tokens.text,
          overflow: "hidden",
          cursor: busy ? "not-allowed" : "pointer",
          position: "relative",
          fontFamily: "'Noto Sans SC', sans-serif",
        }}
      >
        {media ? (
          kind === "video" ? (
            <video src={media.preview} muted playsInline style={{ width: "100%", height: 178, objectFit: "cover" }} />
          ) : (
            <img src={media.preview} alt="人物图片预览" style={{ width: "100%", height: 178, objectFit: "cover" }} />
          )
        ) : (
          <div style={{ height: 178, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 18 }}>
            <div style={{ width: 48, height: 48, borderRadius: 15, background: "var(--et-accent-soft)", color: "var(--et-accent)", display: "grid", placeItems: "center", fontSize: 28, marginBottom: 12 }}>+</div>
            <strong style={{ fontSize: 14 }}>{title}</strong>
            <span style={{ fontSize: 11, color: tokens.textAlpha(0.38), marginTop: 6 }}>{subtitle}</span>
          </div>
        )}
        {(media || loading) && (
          <div style={{ position: "absolute", inset: "auto 8px 8px 8px", borderRadius: 10, padding: "7px 10px", background: "rgba(8,10,20,0.74)", color: "#fff", fontSize: 11, display: "flex", justifyContent: "space-between", gap: 8 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{loading ? "上传并检测中..." : media?.name}</span>
            <span style={{ flexShrink: 0 }}>{media?.duration ? `${media.duration.toFixed(1)}s` : media ? "更换" : ""}</span>
          </div>
        )}
      </button>
    );
  };

  return (
    <main className="ai-tool-surface" style={{ minHeight: "100dvh", background: mode === "light" ? "transparent" : tokens.bg, color: tokens.text, fontFamily: "'Noto Sans SC', sans-serif" }}>
      <input ref={videoInputRef} type="file" accept="video/*" hidden onChange={(event) => void handleVideo(event.target.files?.[0])} />
      <input ref={imageInputRef} type="file" accept="image/*" hidden onChange={(event) => void handleImage(event.target.files?.[0])} />

      <header style={{ padding: isMobile ? "18px 16px 12px" : "28px 32px 20px", maxWidth: 1500, margin: "0 auto" }}>
        <Link href="/agent/aiTool" style={{ color: tokens.textAlpha(0.42), textDecoration: "none", fontSize: 12 }}>← {t("返回 AI 工具箱", "Back to AI Toolbox")}</Link>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, marginTop: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.4, color: "var(--et-accent)", background: "var(--et-accent-soft)", border: "1px solid var(--et-control-selected-border)", borderRadius: 999, padding: "5px 10px" }}>KLING 3.0 · MOTION CONTROL</span>
              <span style={{ fontSize: 11, color: tokens.textAlpha(0.34) }}>{t("人物动作复刻", "Character Motion Remake")}</span>
            </div>
            <h1 style={{ margin: 0, fontSize: isMobile ? 28 : 40, letterSpacing: -1.2 }}>{t("爆款视频复刻", "Viral Video Remake")}</h1>
            <p style={{ margin: "8px 0 0", color: tokens.textAlpha(0.48), fontSize: 14 }}>{t("上传动作参考与人物图片，一键生成同款动作视频", "Transfer reference motion to a character image in one click")}</p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Link href="/agent/asset" style={{ textDecoration: "none", border: `1px solid ${tokens.borderAlpha(0.12)}`, background: tokens.card, color: tokens.textAlpha(0.7), borderRadius: 999, padding: "9px 14px", fontSize: 12 }}>{t("我的资产", "My Assets")}</Link>
          </div>
        </div>
      </header>

      <section style={{ maxWidth: 1500, margin: "0 auto", padding: isMobile ? "8px 16px 80px" : "8px 32px 56px", display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(420px, 0.84fr) minmax(520px, 1.16fr)", gap: 20 }}>
        <div style={{ ...panel, padding: isMobile ? 16 : 20, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div><strong style={{ fontSize: 16 }}>{t("01 添加素材", "01 Add Media")}</strong><p style={{ margin: "5px 0 0", fontSize: 11, color: tokens.textAlpha(0.35) }}>{t("先上传参考动作，再上传要驱动的人物图片", "Upload motion reference and character image")}</p></div>
            <span style={{ fontSize: 11, color: quote ? "#34d399" : tokens.textAlpha(0.32) }}>{quote ? `✓ ${t("报价完成", "Quoted")}` : t("素材体检", "Media check")}</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
            {uploadCard("video", t("上传参考动作视频", "Upload motion video"), t("MP4/MOV · 3-30秒 · 单人物单镜头", "MP4/MOV · 3-30s · one person"), videoMedia)}
            {uploadCard("image", t("上传人物图片", "Upload character image"), t("清晰半身或全身，尽量无遮挡", "Clear half/full body, unobstructed"), imageMedia)}
          </div>

          <div style={{ borderTop: `1px solid ${tokens.borderAlpha(0.07)}`, paddingTop: 18 }}>
            <strong style={{ fontSize: 14 }}>{t("02 动作设置", "02 Motion Settings")}</strong>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginTop: 12 }}>
              {(["video", "image"] as Orientation[]).map((value) => {
                const active = orientation === value;
                return (
                  <button key={value} type="button" onClick={() => setOrientation(value)} disabled={busy} style={{ textAlign: "left", padding: 13, borderRadius: 13, border: `1px solid ${active ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, background: active ? "var(--et-control-selected-bg)" : tokens.textAlpha(0.025), color: tokens.text, cursor: "pointer" }}>
                    <strong style={{ display: "block", fontSize: 12 }}>{value === "video" ? t("跟随视频方向", "Follow video orientation") : t("跟随人物图片方向", "Follow image orientation")}</strong>
                    <span style={{ display: "block", fontSize: 10, color: tokens.textAlpha(0.34), marginTop: 5 }}>{value === "video" ? t("推荐 · 更适合复杂动作", "Recommended · complex motion") : t("更适合保持人物构图", "Preserves image framing")}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "12px 14px", borderRadius: 13, background: tokens.textAlpha(0.025), border: `1px solid ${tokens.borderAlpha(0.07)}`, cursor: "pointer" }}>
            <div><strong style={{ fontSize: 12 }}>{t("保留参考视频原声", "Keep reference audio")}</strong><span style={{ display: "block", fontSize: 10, color: tokens.textAlpha(0.34), marginTop: 4 }}>{t("关闭后生成静音视频", "Turn off for a silent result")}</span></div>
            <input type="checkbox" checked={keepOriginalSound} onChange={(event) => setKeepOriginalSound(event.target.checked)} disabled={busy} style={{ width: 18, height: 18, accentColor: "var(--et-accent)" }} />
          </label>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 8 }}>{t("补充说明（选填）", "Extra guidance (optional)")}</label>
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value.slice(0, 500))} disabled={busy} placeholder={t("例如：保持自然表情，动作稳定，画面写实", "e.g. natural expression, stable movement, realistic look")} style={{ width: "100%", minHeight: 84, resize: "vertical", boxSizing: "border-box", borderRadius: 13, border: `1px solid ${tokens.borderAlpha(0.09)}`, background: tokens.textAlpha(0.025), color: tokens.text, padding: 12, outline: "none", fontFamily: "inherit" }} />
            <span style={{ display: "block", textAlign: "right", color: tokens.textAlpha(0.28), fontSize: 10, marginTop: 4 }}>{prompt.length}/500</span>
          </div>

          <label style={{ display: "flex", alignItems: "flex-start", gap: 9, color: tokens.textAlpha(0.52), fontSize: 11, cursor: "pointer" }}>
            <input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} disabled={busy} style={{ marginTop: 2, accentColor: "var(--et-accent)" }} />
            <span>{t("我已获得素材使用授权，并同意仅迁移动作与表情，不复制人物身份、品牌或受保护内容。", "I have rights to these materials and will only transfer motion and expression.")}</span>
          </label>

          {error && <div style={{ padding: "11px 13px", borderRadius: 12, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.24)", color: "#ef6b72", fontSize: 12 }}>{error}</div>}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, paddingTop: 4 }}>
            <div>
              <span style={{ display: "block", fontSize: 10, color: tokens.textAlpha(0.34) }}>{t("本次预计消耗", "Estimated cost")}</span>
              <strong style={{ fontSize: 21, color: quote ? "var(--et-accent)" : tokens.textAlpha(0.28) }}>{quote ? `${quote.cost} ${t("算力", "credits")}` : "--"}</strong>
              {quote && <span style={{ display: "block", fontSize: 10, color: tokens.textAlpha(0.32) }}>{quote.billableSeconds}s × {quote.creditsPerSecond} {t("算力/秒", "credits/s")}</span>}
            </div>
            <button type="button" onClick={() => void submit()} disabled={!ready} style={{ minWidth: 180, height: 50, border: 0, borderRadius: 14, background: ready ? "var(--et-accent)" : tokens.textAlpha(0.07), color: ready ? "var(--et-on-accent)" : tokens.textAlpha(0.28), fontWeight: 800, fontSize: 14, cursor: ready ? "pointer" : "not-allowed", boxShadow: ready ? "0 12px 30px var(--et-accent-glow)" : "none" }}>{busy ? t("任务处理中...", "Processing...") : t("开始复刻", "Start Remake")}</button>
          </div>
        </div>

        <div style={{ ...panel, minHeight: isMobile ? 460 : 690, padding: isMobile ? 16 : 24, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
            <div><strong style={{ fontSize: 16 }}>{t("预览与生成", "Preview & Generation")}</strong><p style={{ margin: "5px 0 0", color: tokens.textAlpha(0.34), fontSize: 11 }}>{t("迁移动作，不替换人物身份", "Motion transfer without identity copying")}</p></div>
            <span style={{ borderRadius: 999, padding: "5px 9px", background: stage === "completed" ? "rgba(52,211,153,0.1)" : "var(--et-accent-soft)", color: stage === "completed" ? "#34d399" : "var(--et-accent)", fontSize: 10 }}>{stage === "completed" ? t("已完成", "Completed") : stage === "polling" || stage === "submitting" ? t("生成中", "Generating") : t("720P 标准", "720P Standard")}</span>
          </div>

          {stage === "completed" && resultUrl ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 18 }}>
              <video src={resultUrl} controls playsInline style={{ width: "min(100%, 760px)", maxHeight: 540, borderRadius: 18, background: "#090b12", boxShadow: "0 22px 60px rgba(0,0,0,0.24)" }} />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                <button type="button" onClick={() => void handleDownload()} disabled={downloading} style={{ border: 0, cursor: downloading ? "wait" : "pointer", background: "var(--et-accent)", color: "var(--et-on-accent)", borderRadius: 12, padding: "11px 16px", fontSize: 12, fontWeight: 800 }}>{downloading ? t("下载中...", "Downloading...") : t("下载视频", "Download Video")}</button>
                <button onClick={resetResult} style={{ background: tokens.textAlpha(0.04), color: tokens.text, border: `1px solid ${tokens.borderAlpha(0.09)}`, borderRadius: 12, padding: "11px 16px", fontSize: 12, cursor: "pointer" }}>{t("再生成一次", "Generate again")}</button>
                <Link href="/agent/asset" style={{ textDecoration: "none", background: tokens.textAlpha(0.04), color: tokens.text, border: `1px solid ${tokens.borderAlpha(0.09)}`, borderRadius: 12, padding: "11px 16px", fontSize: 12 }}>{t("查看我的资产", "View My Assets")}</Link>
              </div>
            </div>
          ) : stage === "submitting" || stage === "polling" ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
              <div style={{ width: 84, height: 84, borderRadius: 26, background: "var(--et-accent-soft)", border: "1px solid var(--et-control-selected-border)", display: "grid", placeItems: "center", color: "var(--et-accent)", fontSize: 30, boxShadow: "0 18px 50px var(--et-accent-glow)" }}>↗</div>
              <h2 style={{ margin: "22px 0 8px", fontSize: 21 }}>{stage === "submitting" ? t("正在提交任务", "Submitting task") : t("正在复刻人物动作", "Remaking character motion")}</h2>
              <p style={{ margin: 0, color: tokens.textAlpha(0.38), fontSize: 12 }}>{t("可以离开页面，任务完成后仍会保存到我的资产", "You may leave; the result will still be saved")}</p>
              <div style={{ width: "min(520px, 88%)", height: 8, marginTop: 26, borderRadius: 999, background: tokens.textAlpha(0.06), overflow: "hidden" }}><div style={{ height: "100%", width: `${progress}%`, borderRadius: 999, background: "linear-gradient(90deg, var(--et-accent), #67e8f9)", transition: "width .4s ease" }} /></div>
              <span style={{ fontSize: 11, color: tokens.textAlpha(0.32), marginTop: 10 }}>{progress}% · {t("排队 / 生成中", "Queued / generating")}</span>
            </div>
          ) : videoMedia || imageMedia ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
                <div style={{ borderRadius: 16, overflow: "hidden", background: tokens.textAlpha(0.035), minHeight: 220, position: "relative" }}>{videoMedia ? <video src={videoMedia.preview} controls muted playsInline style={{ width: "100%", height: 260, objectFit: "contain", background: "#0a0b10" }} /> : <div style={{ height: 260, display: "grid", placeItems: "center", color: tokens.textAlpha(0.28) }}>{t("等待参考视频", "Waiting for video")}</div>}<span style={{ position: "absolute", left: 10, top: 10, padding: "5px 8px", borderRadius: 999, background: "rgba(8,10,20,.72)", color: "#fff", fontSize: 10 }}>{t("动作参考", "Motion reference")}</span></div>
                <div style={{ borderRadius: 16, overflow: "hidden", background: tokens.textAlpha(0.035), minHeight: 220, position: "relative" }}>{imageMedia ? <img src={imageMedia.preview} alt="人物预览" style={{ width: "100%", height: 260, objectFit: "contain", background: "#0a0b10" }} /> : <div style={{ height: 260, display: "grid", placeItems: "center", color: tokens.textAlpha(0.28) }}>{t("等待人物图片", "Waiting for image")}</div>}<span style={{ position: "absolute", left: 10, top: 10, padding: "5px 8px", borderRadius: 999, background: "rgba(8,10,20,.72)", color: "#fff", fontSize: 10 }}>{t("目标人物", "Target character")}</span></div>
              </div>
              <div style={{ marginTop: 18, padding: 16, borderRadius: 15, background: tokens.textAlpha(0.025), border: `1px solid ${tokens.borderAlpha(0.07)}` }}>
                <strong style={{ fontSize: 12 }}>{t("素材体检", "Media check")}</strong>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginTop: 12 }}>{[t("参考视频 3-30 秒", "Video is 3-30 seconds"), t("建议单人物、单镜头", "One person, one shot"), t("人物半身或全身清晰", "Clear half/full body"), t("手脚尽量完整无遮挡", "Hands and feet unobstructed")].map((item, index) => <div key={item} style={{ display: "flex", gap: 8, alignItems: "center", color: index === 0 && quote ? "#34d399" : tokens.textAlpha(0.48), fontSize: 11 }}><span>{index === 0 && quote ? "✓" : "○"}</span>{item}</div>)}</div>
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24 }}>
              <div style={{ width: 110, height: 110, borderRadius: 34, background: "linear-gradient(145deg, var(--et-accent-soft), rgba(103,232,249,0.08))", border: "1px solid var(--et-control-selected-border)", display: "grid", placeItems: "center", color: "var(--et-accent)", fontSize: 42 }}>◉</div>
              <h2 style={{ margin: "24px 0 8px", fontSize: 22 }}>{t("让一张人物图动起来", "Bring a character image to life")}</h2>
              <p style={{ maxWidth: 430, margin: 0, color: tokens.textAlpha(0.38), fontSize: 12, lineHeight: 1.8 }}>{t("选择动作清晰的参考视频与人物图片。系统只迁移动作和表情，不复制参考人物身份。", "Choose a clear motion video and character image. Only motion and expression are transferred.")}</p>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 10, width: "min(620px, 100%)", marginTop: 24 }}>{[t("动作清晰", "Clear motion"), t("单镜连续", "Single shot"), t("人物无遮挡", "No occlusion")].map((item, index) => <div key={item} style={{ padding: 13, borderRadius: 13, background: tokens.textAlpha(0.025), border: `1px solid ${tokens.borderAlpha(0.07)}`, color: tokens.textAlpha(0.52), fontSize: 11 }}><span style={{ display: "block", color: "var(--et-accent)", marginBottom: 5 }}>0{index + 1}</span>{item}</div>)}</div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
