"use client";

import { useState, useRef, useCallback } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

const COLOR_PRESETS = [
  { label: "珠光白", labelEn: "Pearl White", prompt: "pearl white with subtle shimmer" },
  { label: "哑光黑", labelEn: "Matte Black", prompt: "matte black" },
  { label: "玫瑰金", labelEn: "Rose Gold", prompt: "rose gold metallic" },
  { label: "深海蓝", labelEn: "Ocean Blue", prompt: "deep ocean blue" },
  { label: "森林绿", labelEn: "Forest Green", prompt: "forest green" },
  { label: "香槟金", labelEn: "Champagne Gold", prompt: "champagne gold" },
  { label: "丁香紫", labelEn: "Lilac Purple", prompt: "soft lilac purple" },
  { label: "珊瑚红", labelEn: "Coral Red", prompt: "coral red" },
];

export default function RecolorPage() {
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
      const res = await fetch("/api/ai-tool/recolor", {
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
          promptPreview: `商品换色 · ${prompt.trim().slice(0, 24)}`,
          images: [data.url],
          context: JSON.stringify({
            surface: "agent-aiTool-recolor",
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
    a.download = "recolored.jpg";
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
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("商品换色", "Product Recolor")}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>{t("智能改变产品颜色，保持材质光泽", "Change product colors while keeping material sheen")}</span>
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
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.6), marginBottom: 4 }}>{t("上传商品图片", "Upload a product image")}</p>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.25) }}>{t("AI 会保留形状和材质，只改变颜色", "AI keeps shape and material, only changes the color")}</p>
              </>
            )}
          </div>

          {preview && (
            <button onClick={openFilePicker} style={{ background: tokens.textAlpha(0.05), border: `1px solid ${tokens.borderAlpha(0.08)}`, borderRadius: 8, color: tokens.textAlpha(0.5), fontSize: 12, padding: "8px 0", cursor: "pointer" }}>
              {t("重新上传", "Re-upload")}
            </button>
          )}

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 10 }}>{t("目标颜色描述", "Target color description")}</p>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t("例如：将产品改为深红色哑光质感 / change to deep matte red", "e.g. change the product to a deep matte red finish")}
              rows={3}
              style={{ width: "100%", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.text, fontSize: 13, padding: "8px 10px", resize: "none", outline: "none", boxSizing: "border-box", ...FONT }}
            />
          </div>

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), marginBottom: 10 }}>{t("热门颜色", "Popular colors")}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c.label}
                  aria-pressed={prompt === c.prompt}
                  onClick={() => setPrompt(c.prompt)}
                  style={{ padding: isMobile ? "9px 14px" : "5px 12px", background: prompt === c.prompt ? "var(--et-accent-soft)" : tokens.textAlpha(0.05), border: `1px solid ${prompt === c.prompt ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, borderRadius: 6, color: prompt === c.prompt ? tokens.accentSoft : tokens.textAlpha(0.5), fontSize: 12, cursor: "pointer", ...FONT }}
                >
                  {t(c.label, c.labelEn)}
                </button>
              ))}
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
            {loading ? t("换色中...", "Recoloring...") : t("开始换色", "Start Recolor")}
          </button>
        </div>

        <div style={{ ...CARD, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", height: isMobile ? 380 : undefined }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 48, height: 48, border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
              <p style={{ color: tokens.textAlpha(0.5), fontSize: 13 }}>{t("AI 正在改变颜色...", "AI is changing the color...")}</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <>
              <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 10 : 16, maxWidth: "100%", maxHeight: "calc(100% - 60px)", padding: isMobile ? "12px 16px" : "0 24px", alignItems: "center", justifyContent: "center", overflowY: isMobile ? "auto" : "visible" }}>
                {preview && (
                  <div style={{ textAlign: "center", flex: "0 0 auto" }}>
                    <p style={{ fontSize: 12, color: tokens.textAlpha(0.3), marginBottom: 6 }}>{t("原图", "Original")}</p>
                    <img src={preview} alt="original" style={{ maxWidth: isMobile ? 130 : 200, maxHeight: isMobile ? 130 : 300, objectFit: "contain", borderRadius: 8, border: `1px solid ${tokens.borderAlpha(0.06)}` }} />
                  </div>
                )}
                <div style={{ textAlign: "center", flex: "0 0 auto" }}>
                  <p style={{ fontSize: 12, color: "var(--et-accent)", marginBottom: 6 }}>{t("换色后", "Recolored")}</p>
                  <img src={result} alt="recolored result" style={{ maxWidth: isMobile ? 180 : 280, maxHeight: isMobile ? 170 : 320, objectFit: "contain", borderRadius: 8, border: "1px solid var(--et-accent-soft)" }} />
                </div>
              </div>
              <div style={{ height: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, borderTop: `1px solid ${tokens.borderAlpha(0.06)}`, width: "100%" }}>
                <button onClick={() => setResult(null)} style={{ padding: "8px 16px", background: tokens.textAlpha(0.05), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.textAlpha(0.6), fontSize: 13, cursor: "pointer", ...FONT }}>
                  {t("重新生成", "Regenerate")}
                </button>
                <button className="ai-tool-button-primary" onClick={handleDownload} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 20px", background: "var(--et-accent)", border: "none", borderRadius: 8, color: "var(--et-text)", fontSize: 13, fontWeight: 600, cursor: "pointer", ...FONT }}>
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  {t("下载图片", "Download Image")}
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 80, height: 80, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                <svg width="36" height="36" fill="none" stroke="#6366f1" strokeWidth="1.5" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" /><path d="M12 2a10 10 0 010 20" fill="#8f7cff" />
                  <path d="M12 6v12M6 12h12" />
                </svg>
              </div>
              <p style={{ fontSize: 14, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("上传商品图片并选择目标颜色", "Upload a product image and pick a target color")}</p>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.2) }}>{t("保留材质光泽，智能色彩替换", "Keeps material sheen with smart color replacement")}</p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}
