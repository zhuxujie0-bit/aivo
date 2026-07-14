"use client";

import { useState, useRef, useCallback } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

export default function CutoutPage() {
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setResult(null);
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
    setResult(null);
    try {
      const res = await fetch("/api/ai-tool/cutout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl }),
      });
      const data = await res.json();
      if (data.url) {
        setResult(data.url);
        await saveAiToolGeneration({
          thumbnailUrl: data.url,
          mediaType: "image",
          promptPreview: "AI抠图",
          images: [data.url],
          context: JSON.stringify({
            surface: "agent-aiTool-cutout",
            sourceImageUrl: imageUrl,
          }),
        });
      } else setError(data.error || t("生成失败", "Generation failed"));
    } catch (e) { setError(String(e)); }
    setLoading(false);
  };

  const handleDownload = async () => {
    if (!result) return;
    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl: result, format: "png", quality: 100 }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "cutout.png";
    a.click();
  };

  return (
    <div className="ai-tool-surface" style={{ minHeight: "100vh", background: tokens.bg, ...FONT }}>
      {/* Header */}
      <div style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, padding: isMobile ? "12px 16px" : "14px 24px", display: "flex", alignItems: "center", gap: isMobile ? 10 : 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: tokens.textAlpha(0.45), textDecoration: "none", fontSize: 13, padding: "4px 0", flexShrink: 0 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          {t("全部工具", "All Tools")}
        </Link>
        <span style={{ color: tokens.textAlpha(0.15) }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("AI 抠图", "AI Cutout")}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>{t("自动去除背景，输出透明 PNG", "Auto-removes the background, outputs transparent PNG")}</span>
      </div>

      {/* Body */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "320px 1fr", gap: 24, padding: isMobile ? "16px 16px 84px" : 24, height: isMobile ? "auto" : "calc(100vh - 57px)" }}>
        {/* Left: Upload + Controls */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div
            onClick={openFilePicker}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
            style={{
              ...CARD,
              flex: preview ? "0 0 auto" : "1",
              minHeight: 220,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              position: "relative",
              overflow: "hidden",
              transition: "border-color 0.15s",
            }}
          >
            {preview ? (
              <img src={preview} alt="upload preview" style={{ width: "100%", height: 220, objectFit: "contain", display: "block" }} />
            ) : (
              <>
                <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <svg width="22" height="22" fill="none" stroke="#6366f1" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                </div>
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.6), marginBottom: 4 }}>{t("点击或拖拽上传图片", "Click or drag to upload an image")}</p>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.25) }}>{t("支持 JPG、PNG、WebP", "Supports JPG, PNG, WebP")}</p>
              </>
            )}
          </div>

          {preview && (
            <button
              onClick={openFilePicker}
              style={{ background: tokens.textAlpha(0.05), border: `1px solid ${tokens.borderAlpha(0.08)}`, borderRadius: 8, color: tokens.textAlpha(0.5), fontSize: 12, padding: "8px 0", cursor: "pointer" }}
            >
              {t("重新上传", "Re-upload")}
            </button>
          )}

          {uploading && (
            <div style={{ fontSize: 12, color: "var(--et-accent)", textAlign: "center" }}>{t("上传中...", "Uploading...")}</div>
          )}

          {error && (
            <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.1)", borderRadius: 8, padding: "8px 12px" }}>{error}</div>
          )}

          <button
            className="ai-tool-button-primary"
            onClick={handleGenerate}
            disabled={!imageUrl || loading || uploading}
            style={{
              padding: "12px 0",
              background: (!imageUrl || loading || uploading) ? "var(--et-accent-soft)" : "var(--et-accent)",
              border: "none",
              borderRadius: 10,
              color: (!imageUrl || loading || uploading) ? tokens.textAlpha(0.35) : "var(--et-text)",
              fontSize: 14,
              fontWeight: 700,
              cursor: (!imageUrl || loading || uploading) ? "not-allowed" : "pointer",
              transition: "background 0.15s",
              ...FONT,
            }}
          >
            {loading ? t("抠图中...", "Cutting out...") : t("开始抠图", "Start Cutout")}
          </button>
        </div>

        {/* Right: Result */}
        <div style={{ ...CARD, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", height: isMobile ? 380 : undefined }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 48, height: 48, border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
              <p style={{ color: tokens.textAlpha(0.5), fontSize: 13 }}>{t("AI 正在识别前景...", "AI is detecting the subject...")}</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <>
              <div style={{
                width: "100%",
                height: "calc(100% - 60px)",
                backgroundImage: "repeating-conic-gradient(var(--et-surface-2) 0% 25%, var(--et-surface) 0% 50%)",
                backgroundSize: "20px 20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}>
                <img src={result} alt="cutout result" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
              </div>
              <div style={{ height: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, borderTop: `1px solid ${tokens.borderAlpha(0.06)}`, width: "100%" }}>
                <button
                  className="ai-tool-button-primary"
                  onClick={handleDownload}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 20px", background: "var(--et-accent)", border: "none", borderRadius: 8, color: "var(--et-text)", fontSize: 13, fontWeight: 600, cursor: "pointer", ...FONT }}
                >
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  {t("下载 PNG（含透明）", "Download PNG (transparent)")}
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 80, height: 80, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                <svg width="36" height="36" fill="none" stroke="#6366f1" strokeWidth="1.5" viewBox="0 0 24 24">
                  <path d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18" />
                </svg>
              </div>
              <p style={{ fontSize: 14, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("上传图片后点击\"开始抠图\"", "Upload an image, then click \"Start Cutout\"")}</p>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.2) }}>{t("支持商品图、人像、产品包装等", "Works with product shots, portraits, packaging and more")}</p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}
