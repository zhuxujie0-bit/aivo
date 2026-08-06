"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { COMPACT_IMAGE_DOWNLOAD } from "@/lib/download-format";
import { downloadGeneratedImage } from "@/lib/generated-media-download";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";
import {
  PRODUCT_IMAGE_TRANSLATE_LANGUAGES,
  PRODUCT_IMAGE_TRANSLATE_MODES,
  type ProductImageTranslateMode,
} from "@/lib/product-image-translate";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

function parseProtectedTerms(value: string): string[] {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function ProductImageTranslateInner() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const CARD = { background: tokens.sidebar, border: `1px solid ${tokens.borderAlpha(0.07)}`, borderRadius: 12 };

  const [preview, setPreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState("English");
  const [mode, setMode] = useState<ProductImageTranslateMode>("commerce");
  const [protectedText, setProtectedText] = useState("");
  const [fileMeta, setFileMeta] = useState<{ name: string; size: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const initialImageUrl = searchParams.get("imageUrl");
    if (!initialImageUrl || imageUrl === initialImageUrl) return;
    setError(null);
    setResult(null);
    setImageUrl(initialImageUrl);
    setPreview(initialImageUrl);
    setFileMeta({
      name: t("来自工作台的图片", "Imported from workspace"),
      size: t("已就绪", "Ready"),
    });
  }, [searchParams, imageUrl, t]);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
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
      else setError(t("上传失败，请换一张图片重试", "Upload failed. Please try another image."));
    } catch {
      setError(t("上传失败，请检查网络后重试", "Upload failed. Please check the network and retry."));
    }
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
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    fileInputRef.current?.click();
  }, [handleFile]);

  const handleGenerate = async () => {
    if (!imageUrl || loading || uploading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const protectedTerms = parseProtectedTerms(protectedText);
      const res = await fetch("/api/ai-tool/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl, targetLang, mode, protectedTerms }),
      });
      const data = await res.json();
      if (data.url) {
        setResult(data.url);
        const modeLabel = PRODUCT_IMAGE_TRANSLATE_MODES.find((item) => item.value === mode)?.label || "电商优化";
        await saveAiToolGeneration({
          thumbnailUrl: data.url,
          mediaType: "image",
          promptPreview: `产品图翻译 · ${targetLang} · ${modeLabel}`,
          images: [data.url],
          context: JSON.stringify({
            surface: "agent-aiTool-product-image-translate",
            sourceImageUrl: imageUrl,
            targetLang,
            mode,
            protectedTerms,
          }),
        });
      } else {
        setError(data.error || t("翻译失败，请稍后重试", "Translation failed. Please try again later."));
      }
    } catch (err) {
      setError(String(err));
    }
    setLoading(false);
  };

  const handleDownload = async () => {
    if (!result) return;
    setError(null);
    try {
      await downloadGeneratedImage({
        url: result,
        filename: `product-image-${targetLang.toLowerCase()}-translated`,
        ...COMPACT_IMAGE_DOWNLOAD,
      });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
    }
  };

  return (
    <div className="ai-tool-surface" style={{ minHeight: "100vh", background: "var(--et-bg)", ...FONT }}>
      <div style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, padding: isMobile ? "12px 16px" : "14px 24px", display: "flex", alignItems: "center", gap: isMobile ? 10 : 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: tokens.textAlpha(0.45), textDecoration: "none", fontSize: 13, padding: "4px 0", flexShrink: 0 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          {t("全部工具", "All Tools")}
        </Link>
        <span style={{ color: tokens.textAlpha(0.15) }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("产品图翻译", "Product Image Translation")}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>
          {t("翻译商品图文字，保留原图版式和商品质感", "Translate product-image text while preserving layout and product fidelity")}
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "360px 1fr", gap: 24, padding: isMobile ? "16px 16px 84px" : 24, minHeight: isMobile ? "auto" : "calc(100vh - 57px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>
          <div
            onClick={openFilePicker}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file) handleFile(file);
            }}
            style={{ ...CARD, height: 240, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", overflow: "hidden", position: "relative" }}
          >
            {preview ? (
              <img src={preview} alt="upload preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            ) : (
              <>
                <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--et-control-selected-bg)", border: "1px solid var(--et-control-selected-border)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <svg width="22" height="22" fill="none" stroke="var(--et-accent)" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                </div>
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.6), marginBottom: 4 }}>{t("上传带文字的商品图片", "Upload a product image with text")}</p>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.25) }}>{t("适合包装图、卖点图、详情页图、广告图", "Works for packaging, claim images, detail pages and ads")}</p>
              </>
            )}
          </div>

          {fileMeta && (
            <div style={{ ...CARD, padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 11, color: tokens.textAlpha(0.35), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileMeta.name}</span>
              <span style={{ fontSize: 11, color: uploading ? "var(--et-accent)" : tokens.textAlpha(0.5), flexShrink: 0 }}>{uploading ? t("上传中...", "Uploading...") : fileMeta.size}</span>
            </div>
          )}

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.72), marginBottom: 10 }}>{t("目标语言", "Target language")}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {PRODUCT_IMAGE_TRANSLATE_LANGUAGES.map((lang) => (
                <button
                  key={lang.value}
                  aria-pressed={targetLang === lang.value}
                  onClick={() => setTargetLang(lang.value)}
                  style={{ padding: "8px 12px", background: targetLang === lang.value ? "var(--et-accent)" : tokens.textAlpha(0.05), border: `1px solid ${targetLang === lang.value ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, borderRadius: 999, color: targetLang === lang.value ? "var(--et-on-accent)" : tokens.textAlpha(0.62), fontSize: 12, fontWeight: 700, cursor: "pointer", ...FONT }}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.72), marginBottom: 10 }}>{t("翻译模式", "Translation mode")}</p>
            <div style={{ display: "grid", gap: 8 }}>
              {PRODUCT_IMAGE_TRANSLATE_MODES.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={mode === item.value}
                  onClick={() => setMode(item.value)}
                  style={{ textAlign: "left", padding: "11px 12px", background: mode === item.value ? "var(--et-control-selected-bg)" : tokens.textAlpha(0.04), border: `1px solid ${mode === item.value ? "var(--et-control-selected-border)" : tokens.borderAlpha(0.08)}`, borderRadius: 10, cursor: "pointer", ...FONT }}
                >
                  <span style={{ display: "block", fontSize: 13, fontWeight: 800, color: mode === item.value ? "var(--et-control-selected-text)" : tokens.textAlpha(0.72), marginBottom: 4 }}>{t(item.label, item.labelEn)}</span>
                  <span style={{ display: "block", fontSize: 11, lineHeight: 1.5, color: mode === item.value ? "var(--et-text-muted)" : tokens.textAlpha(0.42) }}>{t(item.description, item.descriptionEn)}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ ...CARD, padding: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.72), marginBottom: 6 }}>{t("保护词（可选）", "Protected terms (optional)")}</p>
            <p style={{ fontSize: 11, color: tokens.textAlpha(0.34), lineHeight: 1.6, marginBottom: 10 }}>
              {t("品牌名、型号、SKU、克重、价格等不想被翻译的词，用逗号或换行分隔。", "Brand names, model numbers, SKUs, weights or prices you do not want translated. Separate by comma or line break.")}
            </p>
            <textarea
              value={protectedText}
              onChange={(event) => setProtectedText(event.target.value)}
              rows={3}
              placeholder={t("例如：AIVO, 120g, SKU-A12", "e.g. AIVO, 120g, SKU-A12")}
              style={{ width: "100%", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.text, fontSize: 13, padding: "9px 10px", resize: "none", outline: "none", boxSizing: "border-box", ...FONT }}
            />
          </div>

          <div style={{ ...CARD, padding: 14, background: `linear-gradient(135deg, ${tokens.sidebar}, rgba(99,102,241,0.10))` }}>
            <p style={{ fontSize: 12, fontWeight: 800, color: tokens.textAlpha(0.72), marginBottom: 8 }}>{t("为什么比普通翻译稳", "Why this is safer")}</p>
            {[
              t("自动保护品牌、规格、单位，避免把商品信息翻坏。", "Protects brand/spec/unit text so product facts are not damaged."),
              t("目标语言变长时，优先压缩成电商短句，减少挤爆版式。", "When text expands, it prefers shorter ecommerce copy to reduce layout overflow."),
              t("强约束模型只改文字，不改商品、背景和光影。", "Strictly asks the model to change text only, not product, background or lighting."),
              t("和工作台里的“图片翻译”共用同一条翻译能力链，效果与扣费一致。", "Uses the same translation engine as the workspace image-translate tool, with matching quality and credits."),
            ].map((item) => (
              <p key={item} style={{ fontSize: 11, color: tokens.textAlpha(0.46), lineHeight: 1.65, marginTop: 4 }}>• {item}</p>
            ))}
          </div>

          {error && <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.1)", borderRadius: 8, padding: "8px 12px" }}>{error}</div>}

          <button
            className="ai-tool-button-primary"
            onClick={handleGenerate}
            disabled={!imageUrl || loading || uploading}
            style={{ padding: "13px 0", background: (!imageUrl || loading || uploading) ? "var(--et-control-disabled-bg)" : "var(--et-accent)", border: (!imageUrl || loading || uploading) ? "1px solid var(--et-control-disabled-border)" : "1px solid var(--et-accent)", borderRadius: 10, color: (!imageUrl || loading || uploading) ? "var(--et-control-disabled-text)" : "var(--et-on-accent)", fontSize: 14, fontWeight: 800, cursor: (!imageUrl || loading || uploading) ? "not-allowed" : "pointer", ...FONT }}
          >
            {loading ? t("翻译中...", "Translating...") : t("开始翻译（5算力）", "Translate (5 credits)")}
          </button>
        </div>

        <div style={{ ...CARD, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: isMobile ? 420 : 560, overflow: "hidden" }}>
          {loading ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 52, height: 52, border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 18px" }} />
              <p style={{ color: tokens.textAlpha(0.6), fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{t("AI 正在识别文字并回填译文...", "AI is detecting text and rendering the translation...")}</p>
              <p style={{ color: tokens.textAlpha(0.3), fontSize: 12 }}>{t("复杂商品图可能需要 30–90 秒", "Complex product images may take 30–90 seconds")}</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : result ? (
            <>
              <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: isMobile ? "column" : "row", gap: 16, alignItems: "center", justifyContent: "center", padding: isMobile ? 16 : 24, boxSizing: "border-box" }}>
                {preview && (
                  <div style={{ textAlign: "center", maxWidth: isMobile ? "100%" : "42%" }}>
                    <p style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginBottom: 8 }}>{t("原图", "Original")}</p>
                    <img src={preview} alt="original product" style={{ maxWidth: "100%", maxHeight: isMobile ? 180 : 420, objectFit: "contain", borderRadius: 10, border: `1px solid ${tokens.borderAlpha(0.08)}` }} />
                  </div>
                )}
                <div style={{ textAlign: "center", maxWidth: isMobile ? "100%" : "52%" }}>
                  <p style={{ fontSize: 12, color: "var(--et-accent)", marginBottom: 8 }}>{t("翻译后", "Translated")}</p>
                  <img src={result} alt="translated product" style={{ maxWidth: "100%", maxHeight: isMobile ? 220 : 460, objectFit: "contain", borderRadius: 10, border: "1px solid var(--et-accent-soft)", boxShadow: "0 18px 60px rgba(0,0,0,0.22)" }} />
                </div>
              </div>
              <div style={{ height: 64, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, borderTop: `1px solid ${tokens.borderAlpha(0.06)}`, width: "100%" }}>
                <button onClick={() => setResult(null)} style={{ padding: "9px 16px", background: tokens.textAlpha(0.05), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.textAlpha(0.62), fontSize: 13, cursor: "pointer", ...FONT }}>
                  {t("重新翻译", "Translate again")}
                </button>
                <button className="ai-tool-button-primary" onClick={handleDownload} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 20px", background: "var(--et-accent)", border: "none", borderRadius: 8, color: "var(--et-on-accent)", fontSize: 13, fontWeight: 700, cursor: "pointer", ...FONT }}>
                  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  {t("下载译图", "Download")}
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center", maxWidth: 360, padding: 24 }}>
              <div style={{ width: 82, height: 82, borderRadius: 24, background: "linear-gradient(135deg, rgba(99,102,241,0.18), rgba(20,184,166,0.14))", border: "1px solid var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}>
                <svg width="38" height="38" fill="none" stroke="var(--et-accent)" strokeWidth="1.5" viewBox="0 0 24 24">
                  <path d="M4 5h9M9 3v2m1 0c-.4 3.2-2 5.7-5 7.5M6 9c1.1 1.4 2.5 2.6 4.2 3.5M14 20l1.2-3m0 0L18 10l2.8 7m-5.6 0h5.6" />
                </svg>
              </div>
              <p style={{ fontSize: 15, color: tokens.textAlpha(0.62), fontWeight: 800, marginBottom: 8 }}>{t("上传商品图后开始翻译", "Upload a product image to start")}</p>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.34), lineHeight: 1.7 }}>
                {t("建议使用文字清晰、分辨率较高的原图；花体字、强反光、复杂纹理背景可能需要人工复核。", "Use clear, high-resolution images. Decorative fonts, glare and busy backgrounds may need manual review.")}
              </p>
            </div>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(event) => { const file = event.target.files?.[0]; if (file) handleFile(file); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}

export default function ProductImageTranslatePage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "var(--et-bg)" }} />}>
      <ProductImageTranslateInner />
    </Suspense>
  );
}
