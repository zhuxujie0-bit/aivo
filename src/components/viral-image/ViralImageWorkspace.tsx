"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import {
  VIRAL_IMAGE_COUNTS,
  VIRAL_IMAGE_RATIOS,
  viralImageCost,
  type ViralImageCount,
  type ViralImageRatio,
} from "@/lib/viral-image-remake";
import { COMPACT_IMAGE_DOWNLOAD } from "@/lib/download-format";
import { downloadGeneratedImage } from "@/lib/generated-media-download";

interface UploadMedia {
  url: string;
  name: string;
  previewUrl: string;
}

type Stage = "idle" | "uploading" | "generating" | "completed" | "failed";

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/upload", { method: "POST", body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.url !== "string") {
    throw new Error(data.error || "图片上传失败，请重试");
  }
  return data.url;
}

function validateImage(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) return "仅支持 JPG、PNG 或 WebP 图片";
  if (file.size > MAX_IMAGE_BYTES) return "单张图片不能超过 25MB";
  return null;
}

export default function ViralImageWorkspace() {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const referenceInputRef = useRef<HTMLInputElement>(null);
  const productsInputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef(new Set<string>());
  const submissionIdRef = useRef<string | null>(null);
  const [referenceImage, setReferenceImage] = useState<UploadMedia | null>(null);
  const [productImages, setProductImages] = useState<UploadMedia[]>([]);
  const [productBrief, setProductBrief] = useState("");
  const [ratio, setRatio] = useState<ViralImageRatio>("1:1");
  const [numImages, setNumImages] = useState<ViralImageCount>(2);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [uploadTarget, setUploadTarget] = useState<"reference" | "products" | null>(null);
  const [resultUrls, setResultUrls] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [downloadingIndex, setDownloadingIndex] = useState<number | null>(null);

  useEffect(() => {
    const previews = previewUrlsRef.current;
    return () => {
      for (const url of previews) URL.revokeObjectURL(url);
      previews.clear();
    };
  }, []);

  const busy = stage === "uploading" || stage === "generating";
  const canGenerate = !!referenceImage && productImages.length > 0 && rightsConfirmed && !busy;
  const cost = viralImageCost(numImages);
  const panel: React.CSSProperties = {
    background: tokens.card,
    border: `1px solid ${tokens.borderAlpha(0.09)}`,
    borderRadius: 22,
    boxShadow: mode === "light"
      ? "0 18px 54px rgba(68,55,113,0.09)"
      : "0 20px 64px rgba(0,0,0,0.24)",
  };

  function makePreview(file: File): string {
    const url = URL.createObjectURL(file);
    previewUrlsRef.current.add(url);
    return url;
  }

  function releasePreview(url: string) {
    URL.revokeObjectURL(url);
    previewUrlsRef.current.delete(url);
  }

  async function handleReference(file: File | undefined) {
    if (!file) return;
    setError("");
    setResultUrls([]);
    const validationError = validateImage(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    const previewUrl = makePreview(file);
    setStage("uploading");
    setUploadTarget("reference");
    try {
      const url = await uploadImage(file);
      setReferenceImage((previous) => {
        if (previous) releasePreview(previous.previewUrl);
        return { url, name: file.name, previewUrl };
      });
      setStage("idle");
    } catch (uploadError) {
      releasePreview(previewUrl);
      setError(uploadError instanceof Error ? uploadError.message : "参考图上传失败");
      setStage("failed");
    } finally {
      setUploadTarget(null);
    }
  }

  async function handleProducts(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    setResultUrls([]);
    const available = 5 - productImages.length;
    const selected = Array.from(files).slice(0, available);
    if (selected.length === 0) {
      setError("商品图最多 5 张，请先移除已有图片");
      return;
    }
    const validationError = selected.map(validateImage).find(Boolean);
    if (validationError) {
      setError(validationError);
      return;
    }

    const pending = selected.map((file) => ({ file, previewUrl: makePreview(file) }));
    setStage("uploading");
    setUploadTarget("products");
    try {
      const uploaded = await Promise.all(
        pending.map(async ({ file, previewUrl }) => ({
          url: await uploadImage(file),
          name: file.name,
          previewUrl,
        })),
      );
      setProductImages((previous) => [...previous, ...uploaded].slice(0, 5));
      setStage("idle");
      if (files.length > available) setError(`已保留前 ${available} 张，商品图最多 5 张`);
    } catch (uploadError) {
      for (const item of pending) releasePreview(item.previewUrl);
      setError(uploadError instanceof Error ? uploadError.message : "商品图上传失败");
      setStage("failed");
    } finally {
      setUploadTarget(null);
    }
  }

  function removeProduct(index: number) {
    setProductImages((previous) => {
      const target = previous[index];
      if (target) releasePreview(target.previewUrl);
      return previous.filter((_, itemIndex) => itemIndex !== index);
    });
    setResultUrls([]);
  }

  async function submit() {
    if (!canGenerate || !referenceImage) return;
    setError("");
    setResultUrls([]);
    setStage("generating");
    const submissionId = submissionIdRef.current ?? crypto.randomUUID();
    submissionIdRef.current = submissionId;

    try {
      const response = await fetch("/api/ai-tool/viral-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceImageUrl: referenceImage.url,
          productImageUrls: productImages.map((image) => image.url),
          productBrief,
          ratio,
          numImages,
          submissionId,
          rightsConfirmed,
        }),
      });
      const data = await response.json().catch(() => ({}));
      submissionIdRef.current = null;
      if (!response.ok) {
        if (response.status === 402 && Number.isFinite(data.balance) && Number.isFinite(data.needed)) {
          throw new Error(`算力不足：当前 ${data.balance}，本次需要 ${data.needed} 算力`);
        }
        throw new Error(data.error || "图片复刻失败，请重试");
      }
      if (!Array.isArray(data.imageUrls) || data.imageUrls.length === 0) {
        throw new Error("生成完成，但未收到图片结果");
      }
      setResultUrls(data.imageUrls.filter((url: unknown): url is string => typeof url === "string"));
      setStage("completed");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "图片复刻失败，请重试");
      setStage("failed");
    }
  }

  async function downloadResult(url: string, index: number) {
    setDownloadingIndex(index);
    setError("");
    try {
      await downloadGeneratedImage({
        url,
        filename: `aivo-viral-remake-${index + 1}`,
        ...COMPACT_IMAGE_DOWNLOAD,
      });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
    } finally {
      setDownloadingIndex(null);
    }
  }

  const uploadShell = (
    kind: "reference" | "products",
    title: string,
    subtitle: string,
    onClick: () => void,
  ) => {
    const loading = uploadTarget === kind;
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        style={{
          minHeight: 154,
          width: "100%",
          borderRadius: 16,
          border: `1px dashed ${tokens.borderAlpha(0.18)}`,
          background: tokens.textAlpha(0.025),
          color: tokens.text,
          cursor: busy ? "not-allowed" : "pointer",
          padding: 18,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "inherit",
        }}
      >
        <span style={{ width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: 15, background: "var(--et-accent-soft)", border: "1px solid var(--et-control-selected-border)", color: "var(--et-accent)", fontSize: 26, marginBottom: 11 }}>+</span>
        <strong style={{ fontSize: 13 }}>{loading ? t("上传中...", "Uploading...") : title}</strong>
        <span style={{ marginTop: 6, color: tokens.textAlpha(0.38), fontSize: 10 }}>{subtitle}</span>
      </button>
    );
  };

  return (
    <main className="ai-tool-surface" style={{ minHeight: "100dvh", background: mode === "light" ? "transparent" : "var(--et-bg)", color: tokens.text, fontFamily: "'Noto Sans SC', sans-serif" }}>
      <input ref={referenceInputRef} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void handleReference(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <input ref={productsInputRef} hidden type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { void handleProducts(event.target.files); event.currentTarget.value = ""; }} />

      <header style={{ maxWidth: 1500, margin: "0 auto", padding: isMobile ? "18px 16px 12px" : "28px 32px 20px" }}>
        <Link href="/agent/aiTool" style={{ color: tokens.textAlpha(0.44), textDecoration: "none", fontSize: 12 }}>← {t("返回 AI 工具箱", "Back to AI Toolbox")}</Link>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, flexWrap: "wrap", marginTop: 16 }}>
          <div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
              <span style={{ padding: "5px 10px", borderRadius: 999, background: "var(--et-accent-soft)", border: "1px solid var(--et-control-selected-border)", color: "var(--et-accent)", fontSize: 10, fontWeight: 800, letterSpacing: 1.2 }}>MULTI-REFERENCE IMAGE</span>
              <span style={{ color: tokens.textAlpha(0.35), fontSize: 11 }}>{t("构图复刻 · 商品保真", "Composition remake · product fidelity")}</span>
            </div>
            <h1 style={{ margin: 0, fontSize: isMobile ? 28 : 40, letterSpacing: -1.2 }}>{t("爆款图片复刻", "Viral Image Remake")}</h1>
            <p style={{ margin: "8px 0 0", color: tokens.textAlpha(0.48), fontSize: 14 }}>{t("学习爆款的构图与光影，换成你自己的商品，不照搬竞品", "Learn the visual formula while keeping your own product identity")}</p>
          </div>
          <Link href="/agent/asset" style={{ padding: "9px 14px", borderRadius: 999, border: `1px solid ${tokens.borderAlpha(0.12)}`, background: tokens.card, color: tokens.textAlpha(0.72), textDecoration: "none", fontSize: 12 }}>{t("我的资产", "My Assets")}</Link>
        </div>
      </header>

      <section style={{ maxWidth: 1500, margin: "0 auto", padding: isMobile ? "8px 16px 80px" : "8px 32px 56px", display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(430px, .86fr) minmax(520px, 1.14fr)", gap: 20 }}>
        <div style={{ ...panel, padding: isMobile ? 16 : 20, display: "flex", flexDirection: "column", gap: 18 }}>
          <div>
            <strong style={{ fontSize: 16 }}>{t("01 上传复刻素材", "01 Upload remake materials")}</strong>
            <p style={{ margin: "5px 0 0", color: tokens.textAlpha(0.36), fontSize: 11 }}>{t("参考图只提供视觉公式，商品图决定最终商品", "The reference supplies visual direction; product images define the product")}</p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}><strong style={{ fontSize: 12 }}>{t("爆款参考图", "Viral reference")}</strong><span style={{ color: "#f59e0b", fontSize: 10 }}>{t("只学构图", "Visual blueprint")}</span></div>
              {referenceImage ? (
                <button type="button" onClick={() => referenceInputRef.current?.click()} disabled={busy} style={{ width: "100%", height: 154, padding: 0, overflow: "hidden", position: "relative", borderRadius: 16, border: "1px solid var(--et-control-selected-border)", background: tokens.textAlpha(0.03), cursor: "pointer" }}>
                  <img src={referenceImage.previewUrl} alt={t("爆款参考图预览", "Reference preview")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  <span style={{ position: "absolute", inset: "auto 8px 8px", padding: "7px 9px", borderRadius: 9, background: "rgba(10,12,20,.76)", color: "#fff", fontSize: 10, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{referenceImage.name} · {t("点击更换", "Replace")}</span>
                </button>
              ) : uploadShell("reference", t("上传爆款参考图", "Upload viral reference"), t("JPG / PNG / WebP · 1 张", "JPG / PNG / WebP · one image"), () => referenceInputRef.current?.click())}
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}><strong style={{ fontSize: 12 }}>{t("我的商品图", "My product images")}</strong><span style={{ color: "#34d399", fontSize: 10 }}>{t("决定商品身份", "Product identity")}</span></div>
              {productImages.length === 0
                ? uploadShell("products", t("上传自己的商品图", "Upload your product images"), t("1-5 张 · 建议多角度", "1-5 images · multiple angles"), () => productsInputRef.current?.click())
                : (
                  <div style={{ minHeight: 154, padding: 8, borderRadius: 16, border: `1px solid ${tokens.borderAlpha(0.09)}`, background: tokens.textAlpha(0.025), display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
                    {productImages.map((image, index) => (
                      <div key={`${image.url}-${index}`} style={{ position: "relative", minHeight: 64, borderRadius: 10, overflow: "hidden", background: tokens.textAlpha(0.04) }}>
                        <img src={image.previewUrl} alt={`${t("商品图", "Product")} ${index + 1}`} style={{ width: "100%", height: "100%", minHeight: 64, objectFit: "cover" }} />
                        <button type="button" onClick={() => removeProduct(index)} disabled={busy} aria-label={t("移除商品图", "Remove product image")} style={{ position: "absolute", right: 4, top: 4, width: 22, height: 22, borderRadius: 999, border: 0, background: "rgba(8,10,18,.78)", color: "#fff", cursor: "pointer" }}>×</button>
                      </div>
                    ))}
                    {productImages.length < 5 && <button type="button" onClick={() => productsInputRef.current?.click()} disabled={busy} style={{ minHeight: 64, borderRadius: 10, border: `1px dashed ${tokens.borderAlpha(0.18)}`, background: "var(--et-accent-soft)", color: "var(--et-accent)", cursor: "pointer", fontSize: 22 }}>+</button>}
                  </div>
                )}
              <span style={{ display: "block", marginTop: 6, color: tokens.textAlpha(0.3), fontSize: 9 }}>{productImages.length}/5 · {t("最多 5 张商品图", "Up to 5 product images")}</span>
            </div>
          </div>

          <div style={{ borderTop: `1px solid ${tokens.borderAlpha(0.07)}`, paddingTop: 18 }}>
            <strong style={{ fontSize: 14 }}>{t("02 输出设置", "02 Output settings")}</strong>
            <div style={{ marginTop: 12 }}>
              <span style={{ display: "block", color: tokens.textAlpha(0.42), fontSize: 10, marginBottom: 7 }}>{t("图片比例", "Aspect ratio")}</span>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                {VIRAL_IMAGE_RATIOS.map((value) => <button key={value} type="button" aria-pressed={ratio === value} onClick={() => setRatio(value)} disabled={busy} style={{ minWidth: 54, padding: "8px 10px", borderRadius: 10, border: `1px solid ${ratio === value ? "var(--et-accent)" : tokens.borderAlpha(0.09)}`, background: ratio === value ? "var(--et-control-selected-bg)" : tokens.textAlpha(0.025), color: ratio === value ? "var(--et-control-selected-text)" : tokens.textAlpha(0.68), cursor: "pointer" }}>{value}</button>)}
              </div>
            </div>
            <div style={{ marginTop: 13 }}>
              <span style={{ display: "block", color: tokens.textAlpha(0.42), fontSize: 10, marginBottom: 7 }}>{t("生成张数", "Number of results")}</span>
              <div style={{ display: "flex", gap: 7 }}>
                {VIRAL_IMAGE_COUNTS.map((value) => <button key={value} type="button" aria-pressed={numImages === value} onClick={() => setNumImages(value)} disabled={busy} style={{ minWidth: 52, padding: "8px 12px", borderRadius: 10, border: `1px solid ${numImages === value ? "var(--et-accent)" : tokens.borderAlpha(0.09)}`, background: numImages === value ? "var(--et-control-selected-bg)" : tokens.textAlpha(0.025), color: numImages === value ? "var(--et-control-selected-text)" : tokens.textAlpha(0.68), cursor: "pointer" }}>{value} {t("张", "")}</button>)}
              </div>
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 8 }}>{t("商品说明（选填）", "Product brief (optional)")}</label>
            <textarea value={productBrief} onChange={(event) => setProductBrief(event.target.value.slice(0, 1200))} disabled={busy} placeholder={t("例如：男士控油洗面奶，瓶身文字和蓝黑配色必须保留；画面用于天猫主图", "e.g. Keep the bottle text and blue-black palette; use as a marketplace hero image")} style={{ width: "100%", minHeight: 86, resize: "vertical", boxSizing: "border-box", borderRadius: 13, border: `1px solid ${tokens.borderAlpha(0.09)}`, background: tokens.textAlpha(0.025), color: tokens.text, padding: 12, outline: "none", fontFamily: "inherit" }} />
            <span style={{ display: "block", textAlign: "right", marginTop: 4, color: tokens.textAlpha(0.28), fontSize: 9 }}>{productBrief.length}/1200</span>
          </div>

          <label style={{ display: "flex", alignItems: "flex-start", gap: 9, color: tokens.textAlpha(0.55), fontSize: 11, cursor: "pointer" }}>
            <input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} disabled={busy} style={{ marginTop: 2, accentColor: "var(--et-accent)" }} />
            <span>{t("我已获得素材使用授权，并同意只借鉴构图、光影与视觉节奏，不复制竞品品牌、商品身份或受保护文案。", "I have rights to these materials and will only borrow visual direction, not protected brand identity or copy.")}</span>
          </label>

          {error && <div style={{ padding: "11px 13px", borderRadius: 12, background: "rgba(239,68,68,.1)", border: "1px solid rgba(239,68,68,.24)", color: "#ef6b72", fontSize: 12 }}>{error}</div>}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
            <div><span style={{ display: "block", color: tokens.textAlpha(0.36), fontSize: 10 }}>{t("本次预计消耗", "Estimated cost")}</span><strong style={{ display: "block", color: "var(--et-accent)", fontSize: 21 }}>{cost} {t("算力", "credits")}</strong><span style={{ color: tokens.textAlpha(0.3), fontSize: 9 }}>{numImages} × {viralImageCost(1)} {t("算力/张", "credits/image")}</span></div>
            <button className="ai-tool-button-primary" type="button" onClick={() => void submit()} disabled={!canGenerate} style={{ minWidth: 178, height: 50, border: 0, borderRadius: 14, background: canGenerate ? "var(--et-accent)" : "var(--et-control-disabled-bg)", color: canGenerate ? "var(--et-on-accent)" : "var(--et-control-disabled-text)", fontWeight: 800, fontSize: 14, cursor: canGenerate ? "pointer" : "not-allowed", boxShadow: canGenerate ? "0 12px 32px var(--et-accent-glow)" : "none" }}>{stage === "generating" ? t("正在复刻...", "Remaking...") : t("开始复刻", "Start Remake")}</button>
          </div>
        </div>

        <div style={{ ...panel, minHeight: isMobile ? 500 : 720, padding: isMobile ? 16 : 24, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
            <div><strong style={{ fontSize: 16 }}>{t("预览与结果", "Preview & results")}</strong><p style={{ margin: "5px 0 0", color: tokens.textAlpha(0.36), fontSize: 11 }}>{t("借鉴爆款视觉公式，但商品始终是你的", "Borrow the visual formula while keeping your product")}</p></div>
            <span style={{ padding: "5px 9px", borderRadius: 999, background: stage === "completed" ? "rgba(52,211,153,.1)" : "var(--et-accent-soft)", color: stage === "completed" ? "#34d399" : "var(--et-accent)", fontSize: 10 }}>{stage === "completed" ? t("已保存", "Saved") : stage === "generating" ? t("生成中", "Generating") : t("商品保真", "Product fidelity")}</span>
          </div>

          {stage === "completed" && resultUrls.length > 0 ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "grid", gridTemplateColumns: resultUrls.length === 1 || isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                {resultUrls.map((url, index) => (
                  <div key={url} style={{ position: "relative", borderRadius: 17, overflow: "hidden", background: tokens.textAlpha(0.035), border: `1px solid ${tokens.borderAlpha(0.08)}` }}>
                    <img src={url} alt={`${t("复刻结果", "Remake result")} ${index + 1}`} style={{ display: "block", width: "100%", maxHeight: 490, aspectRatio: ratio.replace(":", "/"), objectFit: "contain", background: "rgba(8,10,18,.72)" }} />
                    <button type="button" onClick={() => void downloadResult(url, index)} disabled={downloadingIndex === index} style={{ position: "absolute", right: 10, bottom: 10, padding: "8px 11px", border: 0, borderRadius: 10, background: "rgba(8,10,18,.82)", color: "#fff", cursor: downloadingIndex === index ? "wait" : "pointer", fontSize: 10 }}>{downloadingIndex === index ? t("下载中...", "Downloading...") : t("下载", "Download")}</button>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 9, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
                <button type="button" onClick={() => { setResultUrls([]); setStage("idle"); }} style={{ padding: "10px 14px", borderRadius: 11, border: `1px solid ${tokens.borderAlpha(0.09)}`, background: tokens.textAlpha(0.035), color: tokens.text, cursor: "pointer" }}>{t("再生成一组", "Generate another set")}</button>
                <Link href="/agent/asset" style={{ padding: "10px 14px", borderRadius: 11, background: "var(--et-accent)", color: "var(--et-on-accent)", textDecoration: "none", fontWeight: 800, fontSize: 12 }}>{t("查看我的资产", "View My Assets")}</Link>
              </div>
            </div>
          ) : stage === "generating" ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
              <div className="viral-image-pulse" style={{ width: 94, height: 94, display: "grid", placeItems: "center", borderRadius: 30, background: "linear-gradient(145deg, var(--et-accent-soft), rgba(245,158,11,.11))", border: "1px solid var(--et-control-selected-border)", color: "var(--et-accent)", fontSize: 34 }}>↗</div>
              <h2 style={{ margin: "24px 0 8px", fontSize: 21 }}>{t("正在拆解爆款视觉公式", "Rebuilding the visual formula")}</h2>
              <p style={{ margin: 0, color: tokens.textAlpha(0.4), fontSize: 12, lineHeight: 1.8 }}>{t("系统正在匹配构图、光线和色彩，同时锁定你的商品外观。完成后会自动保存到我的资产。", "Matching composition, lighting and palette while preserving your product. Results are saved automatically.")}</p>
              <div style={{ width: "min(520px, 86%)", height: 8, marginTop: 26, borderRadius: 999, overflow: "hidden", background: tokens.textAlpha(0.06) }}><div style={{ width: "62%", height: "100%", borderRadius: 999, background: "linear-gradient(90deg, var(--et-accent), #f59e0b)" }} /></div>
            </div>
          ) : referenceImage || productImages.length > 0 ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
                <div style={{ minHeight: 270, borderRadius: 17, overflow: "hidden", position: "relative", background: tokens.textAlpha(0.035) }}>{referenceImage ? <img src={referenceImage.previewUrl} alt={t("参考构图", "Reference composition")} style={{ width: "100%", height: 300, objectFit: "contain", background: "rgba(8,10,18,.68)" }} /> : <div style={{ height: 300, display: "grid", placeItems: "center", color: tokens.textAlpha(0.28) }}>{t("等待参考图", "Waiting for reference")}</div>}<span style={{ position: "absolute", left: 10, top: 10, padding: "5px 8px", borderRadius: 999, background: "rgba(8,10,18,.76)", color: "#fff", fontSize: 10 }}>{t("学习：构图 / 光影", "Learn: layout / lighting")}</span></div>
                <div style={{ minHeight: 270, borderRadius: 17, overflow: "hidden", position: "relative", background: tokens.textAlpha(0.035) }}>{productImages[0] ? <img src={productImages[0].previewUrl} alt={t("商品身份", "Product identity")} style={{ width: "100%", height: 300, objectFit: "contain", background: "rgba(8,10,18,.68)" }} /> : <div style={{ height: 300, display: "grid", placeItems: "center", color: tokens.textAlpha(0.28) }}>{t("等待商品图", "Waiting for product")}</div>}<span style={{ position: "absolute", left: 10, top: 10, padding: "5px 8px", borderRadius: 999, background: "rgba(8,10,18,.76)", color: "#fff", fontSize: 10 }}>{t("保留：商品 / 品牌", "Preserve: product / brand")}</span></div>
              </div>
              <div style={{ padding: 15, borderRadius: 15, border: `1px solid ${tokens.borderAlpha(0.07)}`, background: tokens.textAlpha(0.025), display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 10 }}>{[t("拆解构图层级", "Analyze hierarchy"), t("锁定商品身份", "Lock product identity"), t("生成原创版本", "Create original version")].map((item, index) => <div key={item} style={{ color: tokens.textAlpha(0.56), fontSize: 11 }}><span style={{ display: "block", color: index === 1 ? "#34d399" : "var(--et-accent)", fontWeight: 800, marginBottom: 5 }}>0{index + 1}</span>{item}</div>)}</div>
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24 }}>
              <div style={{ width: 116, height: 116, borderRadius: 36, background: "linear-gradient(145deg, var(--et-accent-soft), rgba(245,158,11,.1))", border: "1px solid var(--et-control-selected-border)", display: "grid", placeItems: "center", color: "var(--et-accent)", fontSize: 44 }}>◇</div>
              <h2 style={{ margin: "24px 0 8px", fontSize: 22 }}>{t("把爆款视觉变成你的商品图", "Turn a viral visual into your product image")}</h2>
              <p style={{ maxWidth: 480, margin: 0, color: tokens.textAlpha(0.4), fontSize: 12, lineHeight: 1.8 }}>{t("上传一张你喜欢的爆款图，再上传自己的商品。系统学习视觉逻辑，不复制竞品品牌与商品。", "Upload a visual reference and your own product. The system learns the visual logic without copying competitor identity.")}</p>
            </div>
          )}
        </div>
      </section>
      <style>{`@keyframes viralImagePulse{0%,100%{transform:scale(1);opacity:.82}50%{transform:scale(1.05);opacity:1}}.viral-image-pulse{animation:viralImagePulse 1.8s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.viral-image-pulse{animation:none}}`}</style>
    </main>
  );
}
