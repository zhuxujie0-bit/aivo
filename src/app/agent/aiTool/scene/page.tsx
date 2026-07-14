"use client";

import { useState, useRef, useCallback } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

const SCENE_PRESETS = [
  { zh: "白色简约摄影棚，柔和打光", en: "Minimal white studio, soft lighting" },
  { zh: "现代木质桌面，自然光", en: "Modern wooden tabletop, natural light" },
  { zh: "户外绿植花园，阳光明媚", en: "Outdoor green garden, bright sunshine" },
  { zh: "海边沙滩，蓝天白云", en: "Sandy beach, blue sky and white clouds" },
  { zh: "城市街景夜晚，霓虹灯效果", en: "City street at night, neon light effect" },
  { zh: "极简黑色背景，专业产品摄影", en: "Minimal black background, professional product photography" },
];

export default function ScenePage() {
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
  const [prompt, setPrompt] = useState("");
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
    if (!imageUrl || !prompt.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/ai-tool/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl, prompt: prompt.trim() }),
      });
      const data = await res.json();
      if (data.url) {
        setResult(data.url);
        await saveAiToolGeneration({
          thumbnailUrl: data.url,
          mediaType: "image",
          promptPreview: `场景替换 · ${prompt.trim().slice(0, 24)}`,
          images: [data.url],
          context: JSON.stringify({
            surface: "agent-aiTool-scene",
            sourceImageUrl: imageUrl,
            prompt: prompt.trim(),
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
      body: JSON.stringify({ imageUrl: result, format: "jpg", quality: 95 }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "scene-replaced.jpg";
    a.click();
  };

  return (
    <div className="ai-tool-surface" style={{ minHeight: "100vh", background: tokens.bg, ...FONT }}>
      <div style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, padding: isMobile ? "12px 16px" : "14px 24px", display: "flex", alignItems: "center", gap: isMobile ? 10 : 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: tokens.textAlpha(0.45), textDecoration: "none", fontSize: 13, padding: "4px 0", flexShrink: 0 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          {t("全部工具", "All Tools")}
        </Link>
        <span style={{ color: tokens.textAlpha(0.15) }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("场景替换", "Scene Swap")}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>{t("AI 智能替换产品背景场景", "AI replaces the product background scene")}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "340px 1fr", gap: 24, padding: isMobile ? "16px 16px 84px" : 24, height: isMobile ? "auto" : "calc(100vh - 57px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, overflowY: "auto" }}>
          <div
            onClick={openFilePicker}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
            style={{ ...CARD, minHeight: 200, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", overflow: "hidden" }}
          >
            {preview ? (
              <img src={preview} alt="upload preview" style={{ width: "100%", height: 200, objectFit: "contain", display: "block" }} />
            ) : (
              <>
                <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <svg width="22" height="22" fill="none" stroke="#6366f1" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                </div>
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.6), marginBottom: 4 }}>{t("上传产品图片", "Upload a product image")}</p>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.25) }}>{t("AI 会保留商品，替换背景", "AI keeps the product and replaces the background")}</p>
              </>
            )}
          </div>

          {preview && (
            <button onClick={openFilePicker} style={{ background: tokens.textAlpha(0.05), border: `1px solid ${tokens.borderAlpha(0.08)}`, borderRadius: 8, color: tokens.textAlpha(0.5), fontSize: 12, padding: "8px 0", cursor: "pointer" }}>
              {t("重新上传", "Re-upload")}
            </button>
          )}

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 10 }}>{t("场景描述", "Scene description")}</p>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t("描述你想要的背景场景，例如：白色摄影棚，柔和自然光", "Describe the background you want, e.g. white studio with soft natural light")}
              rows={3}
              style={{ width: "100%", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.text, fontSize: 13, padding: "8px 10px", resize: "none", outline: "none", boxSizing: "border-box", ...FONT }}
            />
            <p style={{ fontSize: 11, color: tokens.textAlpha(0.25), marginTop: 6 }}>{t("支持中文或英文描述", "Supports Chinese or English descriptions")}</p>
          </div>

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), marginBottom: 10 }}>{t("快速选择场景", "Quick scene picks")}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {SCENE_PRESETS.map((p) => {
                const text = t(p.zh, p.en);
                return (
                  <button
                    key={p.zh}
                    aria-pressed={prompt === text}
                    onClick={() => setPrompt(text)}
                    style={{ padding: isMobile ? "9px 12px" : "5px 10px", background: prompt === text ? "var(--et-accent-soft)" : tokens.textAlpha(0.05), border: `1px solid ${prompt === text ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, borderRadius: 6, color: prompt === text ? tokens.accentSoft : tokens.textAlpha(0.5), fontSize: 12, cursor: "pointer", textAlign: "left", ...FONT }}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
          </div>

          {uploading && <div style={{ fontSize: 12, color: "var(--et-accent)", textAlign: "center" }}>{t("上传中...", "Uploading...")}</div>}
          {error && <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.1)", borderRadius: 8, padding: "8px 12px" }}>{error}</div>}

          <button
            className="ai-tool-button-primary"
            onClick={handleGenerate}
            disabled={!imageUrl || !prompt.trim() || loading || uploading}
            style={{ padding: "12px 0", background: (!imageUrl || !prompt.trim() || loading || uploading) ? "var(--et-accent-soft)" : "var(--et-accent)", border: "none", borderRadius: 10, color: (!imageUrl || !prompt.trim() || loading || uploading) ? tokens.textAlpha(0.35) : "var(--et-text)", fontSize: 14, fontWeight: 700, cursor: (!imageUrl || !prompt.trim() || loading || uploading) ? "not-allowed" : "pointer", ...FONT }}
          >
            {loading ? t("替换中...", "Swapping...") : t("开始替换场景", "Start Scene Swap")}
          </button>
        </div>

        <div style={{ ...CARD, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", height: isMobile ? 380 : undefined }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 48, height: 48, border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
              <p style={{ color: tokens.textAlpha(0.5), fontSize: 13 }}>{t("AI 正在生成新场景...", "AI is generating the new scene...")}</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <>
              <img src={result} alt="scene result" style={{ maxWidth: "100%", maxHeight: "calc(100% - 60px)", objectFit: "contain", display: "block" }} />
              <div style={{ height: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, borderTop: `1px solid ${tokens.borderAlpha(0.06)}`, width: "100%" }}>
                <button
                  onClick={() => setResult(null)}
                  style={{ padding: "8px 16px", background: tokens.textAlpha(0.05), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.textAlpha(0.6), fontSize: 13, cursor: "pointer", ...FONT }}
                >
                  {t("重新生成", "Regenerate")}
                </button>
                <button
                  className="ai-tool-button-primary"
                  onClick={handleDownload}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 20px", background: "var(--et-accent)", border: "none", borderRadius: 8, color: "var(--et-text)", fontSize: 13, fontWeight: 600, cursor: "pointer", ...FONT }}
                >
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  {t("下载图片", "Download Image")}
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 80, height: 80, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                <svg width="36" height="36" fill="none" stroke="#6366f1" strokeWidth="1.5" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" />
                </svg>
              </div>
              <p style={{ fontSize: 14, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("上传图片并描述目标场景", "Upload an image and describe the target scene")}</p>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.2) }}>{t("保留商品主体，智能替换背景", "Keeps the product subject, smartly replaces the background")}</p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}
