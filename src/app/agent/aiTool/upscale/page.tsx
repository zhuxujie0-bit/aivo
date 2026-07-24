"use client";

import { useState, useRef, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { downloadGeneratedImage } from "@/lib/generated-media-download";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

function UpscaleContent() {
  const searchParams = useSearchParams();
  const isEnhance = searchParams.get("mode") === "enhance";
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const CARD = { background: tokens.sidebar, border: `1px solid ${tokens.borderAlpha(0.07)}`, borderRadius: 12 };

  const [preview, setPreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [enhanceMode, setEnhanceMode] = useState<"preserve" | "creative">("preserve");
  const [fileMeta, setFileMeta] = useState<{ name: string; size: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setNotice(null);
    setResult(null);
    setFileMeta({ name: file.name, size: `${(file.size / 1024 / 1024).toFixed(1)} MB` });
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.url) setImageUrl(data.url);
      else setError(t("上传失败", "Upload failed"));
    } catch { setError(t("上传失败", "Upload failed")); }
    setUploading(false);
  }, [t]);

  const openFilePicker = useCallback(async () => {
    if (typeof window !== "undefined" && "showOpenFilePicker" in window) {
      try {
        const [handle] = await (window as Window & { showOpenFilePicker: (o: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker({
          types: [{ description: "Images", accept: { "image/*": [".jpg", ".jpeg", ".png", ".webp", ".heic"] } }],
          multiple: false,
        });
        handleFile(await handle.getFile());
        return;
      } catch (err) { if ((err as Error).name === "AbortError") return; }
    }
    fileInputRef.current?.click();
  }, [handleFile]);

  const handleGenerate = async () => {
    if (!imageUrl || loading) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    setResult(null);
    try {
      const endpoint = isEnhance ? "/api/ai-tool/enhance" : "/api/ai-tool/upscale";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEnhance ? { imageUrl, mode: enhanceMode } : { imageUrl }),
      });
      const data = await res.json();
      if (data.url) {
        setResult(data.url);
        setNotice(data.notice || (isEnhance && enhanceMode === "preserve" ? t("已按保真模式处理，产品结构、文字与透明材质不会被 AI 重绘。", "Processed in preservation mode. Product structure, text, and transparent materials were not redrawn by AI.") : null));
        await saveAiToolGeneration({
          thumbnailUrl: data.url,
          mediaType: "image",
          promptPreview: isEnhance ? (enhanceMode === "preserve" ? "AI超清 · 保真" : "AI超清 · 质感增强") : "无损放大",
          images: [data.url],
          context: JSON.stringify({
            surface: isEnhance ? "agent-aiTool-enhance" : "agent-aiTool-upscale",
            sourceImageUrl: imageUrl,
            mode: isEnhance ? enhanceMode : "upscale",
          }),
        });
      } else setError(data.error || t("处理失败", "Processing failed"));
    } catch (e) { setError(String(e)); }
    setLoading(false);
  };

  const handleDownload = async () => {
    if (!result) return;
    setError(null);
    try {
      await downloadGeneratedImage({ url: result, filename: isEnhance ? "enhanced" : "upscaled-4x", format: "png", quality: 100 });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
    }
  };

  const title = isEnhance ? t("AI 超清", "AI Enhance") : t("无损放大", "Lossless Upscale");
  const headerDesc = isEnhance ? t("智能提升画质，让模糊变清晰", "Smart quality boost that turns blur into clarity") : t("4× 无损放大，保持原图清晰度", "4× lossless upscaling, keeps original sharpness");
  const btnLabel = loading ? t("处理中...", "Processing...") : isEnhance ? t("开始超清处理", "Start Enhancement") : t("开始放大", "Start Upscale");
  const emptyTitle = isEnhance ? t("上传图片后开始超清处理", "Upload an image to start enhancing") : t("上传图片后开始放大", "Upload an image to start upscaling");
  const emptyDesc = isEnhance ? t("AI 智能增强画质细节，去除噪点和模糊", "AI enhances detail, removes noise and blur") : t("输出分辨率自动提升 4 倍", "Output resolution automatically increased 4×");

  return (
    <div className="ai-tool-surface" style={{ minHeight: "100vh", background: tokens.bg, ...FONT }}>
      {/* Header */}
      <div style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, padding: isMobile ? "12px 16px" : "14px 24px", display: "flex", alignItems: "center", gap: isMobile ? 10 : 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: tokens.textAlpha(0.45), textDecoration: "none", fontSize: 13, padding: "4px 0", flexShrink: 0 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          {t("全部工具", "All Tools")}
        </Link>
        <span style={{ color: tokens.textAlpha(0.15) }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{title}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>{headerDesc}</span>
      </div>

      {/* Body — fixed height grid, left sidebar + right canvas */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "300px 1fr", height: isMobile ? "auto" : "calc(100vh - 57px)" }}>

        {/* ── Left sidebar ── */}
        <div style={{ borderRight: isMobile ? "none" : `1px solid ${tokens.borderAlpha(0.06)}`, borderBottom: isMobile ? `1px solid ${tokens.borderAlpha(0.06)}` : "none", padding: 20, display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>

          {/* Upload zone — fixed 240px, never stretches */}
          <div
            onClick={openFilePicker}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
            style={{
              ...CARD,
              height: 240,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              overflow: "hidden",
              flexShrink: 0,
              position: "relative",
              transition: "border-color 0.15s",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--et-accent)")}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = tokens.borderAlpha(0.07))}
          >
            {preview ? (
              <>
                <img src={preview} alt="preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                {/* Re-upload overlay on hover */}
                <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", opacity: 0, transition: "opacity 0.15s" }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = "0")}
                >
                  <span style={{ color: "#fff", fontSize: 12, fontWeight: 600 }}>{t("点击重新上传", "Click to re-upload")}</span>
                </div>
              </>
            ) : (
              <>
                <div style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 10 }}>
                  <svg width="20" height="20" fill="none" stroke="#6366f1" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                </div>
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.55), marginBottom: 4 }}>{t("点击或拖拽上传图片", "Click or drag to upload an image")}</p>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.22) }}>JPG · PNG · WebP · HEIC</p>
              </>
            )}
          </div>

          {/* File meta — only when uploaded */}
          {fileMeta && (
            <div style={{ ...CARD, padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11, color: tokens.textAlpha(0.35), maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileMeta.name}</span>
              <span style={{ fontSize: 11, color: uploading ? "var(--et-accent)" : tokens.textAlpha(0.5), flexShrink: 0 }}>
                {uploading ? t("上传中...", "Uploading...") : fileMeta.size}
              </span>
            </div>
          )}

          {/* Mode info — different per mode */}
          <div style={{ ...CARD, padding: "12px 14px" }}>
            {isEnhance ? (
              <>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), marginBottom: 8 }}>{t("处理模式", "Processing mode")}</p>
                <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
                  <button
                    type="button"
                    onClick={() => setEnhanceMode("preserve")}
                    style={{ padding: "9px 10px", borderRadius: 8, textAlign: "left", cursor: "pointer", fontFamily: "inherit", border: `1px solid ${enhanceMode === "preserve" ? "var(--et-accent)" : tokens.borderAlpha(0.1)}`, background: enhanceMode === "preserve" ? "var(--et-accent-soft)" : tokens.textAlpha(0.03), color: tokens.text }}
                  >
                    <strong style={{ display: "block", fontSize: 12 }}>{t("保真超清 · 推荐", "Preservation Enhance · Recommended")}</strong>
                    <span style={{ display: "block", fontSize: 10, color: tokens.textAlpha(0.45), marginTop: 3 }}>{t("锐化、降噪、放大，不重绘产品轮廓、Logo、文字或透明材质。", "Sharpens, denoises, and upscales without redrawing product outlines, logos, text, or transparent materials.")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnhanceMode("creative")}
                    style={{ padding: "9px 10px", borderRadius: 8, textAlign: "left", cursor: "pointer", fontFamily: "inherit", border: `1px solid ${enhanceMode === "creative" ? "var(--et-accent)" : tokens.borderAlpha(0.1)}`, background: enhanceMode === "creative" ? "var(--et-accent-soft)" : tokens.textAlpha(0.03), color: tokens.text }}
                  >
                    <strong style={{ display: "block", fontSize: 12 }}>{t("质感增强 Beta · Seedream", "Creative Enhance Beta · Seedream")}</strong>
                    <span style={{ display: "block", fontSize: 10, color: tokens.textAlpha(0.45), marginTop: 3 }}>{t("始终调用 Seedream 5.0 Pro；透明图会先转为白底参考，结果生成后请确认产品细节。", "Always calls Seedream 5.0 Pro. Transparent images are flattened to a white reference; review product details after generation.")}</span>
                  </button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--et-accent-soft)", border: "1px solid var(--et-accent)", borderRadius: 8 }}>
                  <svg width="14" height="14" fill="none" stroke={tokens.accentSoft} strokeWidth="2" viewBox="0 0 24 24"><path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7z" /></svg>
                  <div>
                    <p style={{ fontSize: 12, fontWeight: 600, color: tokens.accentSoft }}>{t("AI 画质增强", "AI Quality Enhancement")}</p>
                    <p style={{ fontSize: 10, color: "var(--et-text-muted)", marginTop: 2 }}>{t("去噪 · 锐化 · 细节还原 · 色彩增强", "Denoise · Sharpen · Detail Recovery · Color Boost")}</p>
                  </div>
                </div>
              </>
            ) : (
              <>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), marginBottom: 8 }}>{t("放大倍率", "Upscale factor")}</p>
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--et-accent-soft)", border: "1px solid var(--et-accent)", borderRadius: 8 }}>
                  <svg width="14" height="14" fill="none" stroke={tokens.accentSoft} strokeWidth="2" viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
                  <div>
                    <p style={{ fontSize: 12, fontWeight: 600, color: tokens.accentSoft }}>{t("4× 无损放大", "4× Lossless Upscale")}</p>
                    <p style={{ fontSize: 10, color: "var(--et-text-muted)", marginTop: 2 }}>{t("AuraSR · 保持边缘清晰 · 无压缩损失", "AuraSR · Crisp edges · No compression loss")}</p>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Error */}
          {error && (
            <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8, padding: "8px 12px" }}>
              {error}
            </div>
          )}

          {notice && (
            <div style={{ fontSize: 12, color: tokens.textAlpha(0.68), background: "var(--et-accent-soft)", border: "1px solid var(--et-accent)", borderRadius: 8, padding: "8px 12px" }}>
              {notice}
            </div>
          )}

          {/* Generate button — always at natural position, not pushed to bottom */}
          <button
            className="ai-tool-button-primary"
            onClick={handleGenerate}
            disabled={!imageUrl || loading || uploading}
            style={{
              padding: "13px 0",
              background: (!imageUrl || loading || uploading) ? "var(--et-accent-soft)" : "var(--et-accent)",
              border: "none",
              borderRadius: 10,
              color: (!imageUrl || loading || uploading) ? tokens.textAlpha(0.4) : "var(--et-text)",
              fontSize: 14,
              fontWeight: 700,
              cursor: (!imageUrl || loading || uploading) ? "not-allowed" : "pointer",
              transition: "background 0.15s",
              ...FONT,
            }}
          >
            {btnLabel}
          </button>
        </div>

        {/* ── Right canvas ── */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: isMobile ? "24px 16px 84px" : 32, position: "relative", height: isMobile ? 420 : undefined }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 52, height: 52, border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 18px" }} />
              <p style={{ color: tokens.textAlpha(0.6), fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{isEnhance ? t("AI 正在增强画质...", "AI is enhancing quality...") : t("AI 正在放大图片...", "AI is upscaling the image...")}</p>
              <p style={{ color: tokens.textAlpha(0.3), fontSize: 12 }}>{t("通常需要 20–60 秒", "Usually takes 20–60 seconds")}</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <img
                src={result}
                alt="result"
                style={{ maxWidth: "100%", maxHeight: "calc(100% - 64px)", objectFit: "contain", borderRadius: 8, boxShadow: "0 8px 48px rgba(0,0,0,0.6)" }}
              />
              <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
                <button
                  onClick={() => setResult(null)}
                  style={{ padding: "9px 18px", background: tokens.textAlpha(0.06), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.textAlpha(0.6), fontSize: 13, cursor: "pointer", ...FONT }}
                >
                  {t("重新处理", "Process again")}
                </button>
                <button
                  className="ai-tool-button-primary"
                  onClick={handleDownload}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 22px", background: "var(--et-accent)", border: "none", borderRadius: 8, color: "var(--et-text)", fontSize: 13, fontWeight: 600, cursor: "pointer", ...FONT }}
                >
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  {t("下载高清图", "Download HD image")}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 72, height: 72, borderRadius: "50%", background: "var(--et-accent-soft)", border: "1px solid var(--et-accent)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                {isEnhance ? (
                  <svg width="32" height="32" fill="none" stroke="#6366f1" strokeWidth="1.5" viewBox="0 0 24 24">
                    <path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7z" />
                  </svg>
                ) : (
                  <svg width="32" height="32" fill="none" stroke="#6366f1" strokeWidth="1.5" viewBox="0 0 24 24">
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  </svg>
                )}
              </div>
              <p style={{ fontSize: 15, fontWeight: 600, color: tokens.textAlpha(0.45), marginBottom: 6 }}>{emptyTitle}</p>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.2) }}>{emptyDesc}</p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}

export default function UpscalePage() {
  return (
    <Suspense>
      <UpscaleContent />
    </Suspense>
  );
}
