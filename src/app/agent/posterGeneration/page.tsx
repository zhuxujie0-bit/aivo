"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { COMPACT_IMAGE_DOWNLOAD } from "@/lib/download-format";
import { downloadGeneratedImage } from "@/lib/generated-media-download";

// title/desc (zh) are also sent to the generation API as the prompt — do not
// translate them at the source. titleEn/descEn are display-only.
const DESIGN_OPTIONS = [
  {
    id: 1,
    title: "简约现代风格",
    titleEn: "Minimal Modern Style",
    desc: "干净的白色背景，精致的产品展示，突出产品质感与细节",
    descEn: "Clean white background with refined product display, highlighting texture and detail",
  },
  {
    id: 2,
    title: "生活场景风格",
    titleEn: "Lifestyle Scene Style",
    desc: "将产品融入真实使用场景，传递使用价值与生活方式",
    descEn: "Place the product in real-life scenes to convey value and lifestyle",
  },
  {
    id: 3,
    title: "高端大气风格",
    titleEn: "Premium Style",
    desc: "深色背景加上光影效果，突显产品的高端质感与品牌调性",
    descEn: "Dark background with dramatic lighting to emphasize premium quality and brand tone",
  },
  {
    id: 4,
    title: "促销活动风格",
    titleEn: "Promotional Style",
    desc: "鲜明的色彩对比，清晰的促销信息，有效传递折扣与卖点",
    descEn: "Bold color contrast and clear promo messaging to communicate discounts and selling points",
  },
];

const OUTPUT_GRADS = [
  "linear-gradient(135deg, #1a0a40, #3a1a7a)",
  "linear-gradient(135deg, #0a2a1a, #1a5a3a)",
  "linear-gradient(135deg, #3a0a0a, #7a1a1a)",
  "linear-gradient(135deg, #0a1a3a, #1a3a7a)",
  "linear-gradient(135deg, #2a1a0a, #5a3a1a)",
  "linear-gradient(135deg, #1a0a2a, #3a1a5a)",
  "linear-gradient(135deg, #0a3a2a, #1a6a4a)",
  "linear-gradient(135deg, #3a2a0a, #7a5a1a)",
  "linear-gradient(135deg, #1a1a3a, #3a3a7a)",
  "linear-gradient(135deg, #2a0a1a, #5a1a3a)",
];

function PosterGenerationContent() {
  const searchParams = useSearchParams();
  const isAiTool = searchParams.get("type") === "AiTool";
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const [messages, setMessages] = useState<Array<{ type: "user" | "ai" | "gen"; content: string; selected?: number; generated?: boolean }>>([
    { type: "ai", content: "inquiry" },
  ]);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [imageCount, setImageCount] = useState(1);
  const [model, setModel] = useState("AIVO Image 2");
  const [ratio, setRatio] = useState("1:1");
  const [prompt, setPrompt] = useState("");
  const [showQueuePanel, setShowQueuePanel] = useState(false);
  const [generatedImages, setGeneratedImages] = useState<string[]>([]);
  const chatRef = useRef<HTMLDivElement>(null);

  // AiTool page state
  const [toolGenerating, setToolGenerating] = useState(false);
  const [toolImages, setToolImages] = useState<string[]>([]);
  const [toolError, setToolError] = useState<string | null>(null);
  const [toolUploadUrl, setToolUploadUrl] = useState<string | null>(null);
  const [toolUploadPreview, setToolUploadPreview] = useState<string | null>(null);
  const [toolUploading, setToolUploading] = useState(false);
  const [toolDownloadingUrl, setToolDownloadingUrl] = useState<string | null>(null);
  const productFileRef = useRef<HTMLInputElement>(null);

  const handleToolUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setToolUploadPreview(URL.createObjectURL(file));
    setToolUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.url) setToolUploadUrl(data.url);
      else setToolError("Upload failed: " + (data.error || "unknown"));
    } catch {
      setToolError("Upload request failed");
    } finally {
      setToolUploading(false);
    }
  };

  const handleToolGenerate = async () => {
    if (toolGenerating) return;
    setToolGenerating(true);
    setToolError(null);
    try {
      const results = await Promise.all(
        Array.from({ length: imageCount }, () =>
          fetch("/api/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: prompt || "professional e-commerce product photo", imageUrl: toolUploadUrl, ratio }),
          }).then((r) => r.json())
        )
      );
      const urls = results.map((d) => d.imageUrl).filter(Boolean) as string[];
      if (urls.length > 0) { setToolImages((prev) => [...urls, ...prev]); }
      else setToolError(results[0]?.error || "No image returned");
    } catch {
      setToolError("Request failed");
    } finally {
      setToolGenerating(false);
    }
  };

  const handleToolDownload = async (url: string, index: number) => {
    setToolDownloadingUrl(url);
    setToolError(null);
    try {
      await downloadGeneratedImage({
        url,
        filename: `aivo-viral-image-${index + 1}`,
        ...COMPACT_IMAGE_DOWNLOAD,
      });
    } catch (downloadError) {
      setToolError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
    } finally {
      setToolDownloadingUrl(null);
    }
  };

  const handleSelectOption = async (id: number) => {
    setSelectedOption(id);
    setMessages((prev) => [...prev, { type: "user", content: t(`选择第 ${id} 项`, `Selected option ${id}`) }]);
    setGenerating(true);
    const option = DESIGN_OPTIONS.find((o) => o.id === id);
    const optionPrompt = option ? `${option.title}: ${option.desc}` : `design option ${id}`;
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: optionPrompt, ratio }),
      });
      const data = await res.json();
      if (data.imageUrl) {
        setGeneratedImages((prev) => [data.imageUrl, ...prev]);
      }
    } catch {
      // silently fall through — generated stays false
    } finally {
      setGenerating(false);
      setGenerated(true);
      setMessages((prev) => [...prev, { type: "gen", content: "gen", generated: true }]);
    }
  };

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages]);

  if (isAiTool) {
    return (
      <div style={{ minHeight: "100vh", background: tokens.bg, display: "flex", flexDirection: "column" }}>
        <input ref={productFileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleToolUpload} />
        {/* Top Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "16px 24px",
            borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`,
            background: tokens.sidebar,
          }}
        >
          <h1 style={{ fontSize: isMobile ? 18 : 22, fontWeight: "700", color: tokens.text }}>{t("爆款图片复刻", "Viral Image Remake")}</h1>
          {!isMobile && (
          <div style={{ display: "flex", gap: 8 }}>
            {[{ label: t("≡ 队列任务", "≡ Queue") }, { label: t("邀请好友 领算力", "Invite Friends, Earn Compute"), gradient: true }, { label: t("🕐 历史记录", "🕐 History") }, { label: t("⬇ 下载文件", "⬇ Downloads") }].map((btn) => (
              <button
                key={btn.label}
                style={{
                  padding: "7px 14px",
                  borderRadius: 999,
                  border: `1px solid ${tokens.borderAlpha(0.1)}`,
                  background: btn.gradient ? "var(--et-accent)" : tokens.card,
                  color: btn.gradient ? "var(--et-text)" : tokens.text,
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>
          )}
        </div>

        {/* Split Layout */}
        <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", flex: 1 }}>
          {/* Left Panel */}
          <div
            style={{
              width: isMobile ? "100%" : 430,
              flexShrink: 0,
              borderRight: `1px solid ${tokens.borderAlpha(0.06)}`,
              padding: 20,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 20,
            }}
          >
            {/* Upload Reference */}
            <div>
              <p style={{ fontSize: 13, fontWeight: "600", color: tokens.textAlpha(0.7), marginBottom: 10 }}>{t("上传爆款参考内容", "Upload viral reference")}</p>
              <div
                style={{
                  borderRadius: 10,
                  border: `1px dashed ${tokens.borderAlpha(0.15)}`,
                  background: tokens.card,
                  padding: 24,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  cursor: "pointer",
                  minHeight: 100,
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    background: "var(--et-accent)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <svg width="18" height="18" fill="none" stroke="#f4f4f5" strokeWidth="2.5" viewBox="0 0 24 24">
                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </div>
                <span style={{ fontSize: 13, color: tokens.text, fontWeight: "600" }}>{t("上传爆款参考内容", "Upload viral reference")}</span>
                <span style={{ fontSize: 11, color: tokens.textAlpha(0.35), textAlign: "center" }}>{t("支持单张/多张PNG, JPG, 最大 10MB", "Single/multiple PNG, JPG, max 10MB")}</span>
              </div>
            </div>

            {/* Upload Product */}
            <div>
              <p style={{ fontSize: 13, fontWeight: "600", color: tokens.textAlpha(0.7), marginBottom: 10 }}>{t("上传产品素材", "Upload product asset")}</p>
              <div
                onClick={() => productFileRef.current?.click()}
                style={{
                  borderRadius: 10,
                  border: toolUploadPreview ? `2px solid ${tokens.accent}` : `1px dashed ${tokens.borderAlpha(0.15)}`,
                  background: tokens.card,
                  padding: toolUploadPreview ? 0 : 24,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  cursor: "pointer",
                  minHeight: 100,
                  overflow: "hidden",
                  position: "relative",
                }}
              >
                {toolUploadPreview ? (
                  <>
                    <img src={toolUploadPreview} alt="product" style={{ width: "100%", maxHeight: 180, objectFit: "cover" }} />
                    {toolUploading && (
                      <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ fontSize: 13, color: "var(--et-text)" }}>{t("上传中...", "Uploading...")}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: "var(--et-accent)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <svg width="18" height="18" fill="none" stroke="#f4f4f5" strokeWidth="2.5" viewBox="0 0 24 24">
                        <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                    </div>
                    <span style={{ fontSize: 13, color: tokens.text, fontWeight: "600" }}>{t("上传产品素材", "Upload product asset")}</span>
                    <span style={{ fontSize: 11, color: tokens.textAlpha(0.35) }}>{t("支持 PNG, JPG, 最大 10MB", "PNG, JPG, max 10MB")}</span>
                  </>
                )}
              </div>
            </div>

            {/* Model */}
            <div>
              <p style={{ fontSize: 13, fontWeight: "600", color: tokens.textAlpha(0.7), marginBottom: 10 }}>{t("模型选择", "Model")}</p>
              <div style={{ display: "flex", gap: 8 }}>
                {["AIVO Image 2", "AIVO 3.0", "AIVO 2.0"].map((m) => (
                  <button
                    key={m}
                    onClick={() => setModel(m)}
                    style={{
                      flex: 1,
                      padding: "7px 4px",
                      borderRadius: 999,
                      border: "none",
                      background: model === m ? tokens.accent : tokens.card,
                      color: model === m ? "var(--et-text)" : tokens.text,
                      fontSize: 11,
                      cursor: "pointer",
                      fontWeight: model === m ? "700" : "400",
                    }}
                  >
                    {m.replace("ENGINTEL ", "")}
                  </button>
                ))}
              </div>
            </div>

            {/* Count Slider */}
            <div>
              <p style={{ fontSize: 13, fontWeight: "600", color: tokens.textAlpha(0.7), marginBottom: 10 }}>{t("生成数量", "Image count")}</p>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={imageCount}
                  onChange={(e) => setImageCount(Number(e.target.value))}
                  style={{ flex: 1, accentColor: tokens.accent }}
                />
                <span style={{ fontSize: 14, fontWeight: "700", color: tokens.text, minWidth: 40 }}>{t(`${imageCount} 张`, `${imageCount} imgs`)}</span>
              </div>
            </div>

            {/* Ratio */}
            <div>
              <p style={{ fontSize: 13, fontWeight: "600", color: tokens.textAlpha(0.7), marginBottom: 10 }}>{t("比例", "Ratio")}</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
                {[
                  { label: "1:1", w: 1, h: 1 }, { label: "3:2", w: 3, h: 2 }, { label: "2:3", w: 2, h: 3 },
                  { label: "3:4", w: 3, h: 4 }, { label: "4:3", w: 4, h: 3 }, { label: "4:5", w: 4, h: 5 },
                  { label: "9:16", w: 9, h: 16 }, { label: "16:9", w: 16, h: 9 }, { label: "21:9", w: 21, h: 9 },
                ].map((r) => {
                  const scale = Math.min(24 / r.w, 24 / r.h);
                  return (
                    <button
                      key={r.label}
                      onClick={() => setRatio(r.label)}
                      style={{
                        padding: "6px 4px",
                        borderRadius: 6,
                        border: `1px solid ${ratio === r.label ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`,
                        background: ratio === r.label ? "var(--et-accent-soft)" : tokens.card,
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 3,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 24 }}>
                        <div style={{ width: r.w * scale, height: r.h * scale, border: `1.5px solid ${ratio === r.label ? "var(--et-accent)" : tokens.borderAlpha(0.3)}` }} />
                      </div>
                      <span style={{ fontSize: 9, color: tokens.textAlpha(0.5) }}>{r.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Prompt */}
            <div>
              <p style={{ fontSize: 13, fontWeight: "600", color: tokens.textAlpha(0.7), marginBottom: 10 }}>{t("补充提示词", "Extra prompt")}</p>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t("如：添加618促销氛围、突出产品卖点、增强质感、优化背景...", "e.g. add 618 promo vibe, highlight selling points, enhance texture, refine background...")}
                style={{
                  width: "100%",
                  minHeight: 80,
                  background: tokens.card,
                  border: `1px solid ${tokens.borderAlpha(0.08)}`,
                  borderRadius: 8,
                  padding: "10px 12px",
                  color: tokens.text,
                  fontSize: 13,
                  resize: "vertical",
                  outline: "none",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              />
            </div>

            {/* Generate Button */}
            {toolError && (
              <div style={{ padding: "10px 12px", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, color: tokens.danger, fontSize: 12 }}>
                {toolError}
              </div>
            )}
            <button
              onClick={handleToolGenerate}
              disabled={toolGenerating}
              style={{
                width: "100%",
                padding: "12px 0",
                borderRadius: 999,
                background: toolGenerating ? "var(--et-accent-soft)" : "var(--et-accent)",
                border: "none",
                color: "var(--et-text)",
                fontSize: 14,
                fontWeight: "600",
                cursor: toolGenerating ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                marginTop: "auto",
                boxShadow: toolGenerating ? "none" : "0 4px 16px var(--et-accent-glow)",
              }}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <polygon points="5 3 19 12 5 21 5 3" fill="currentColor" />
              </svg>
              {toolGenerating ? t(`生成中... (${imageCount}张)`, `Generating... (${imageCount})`) : t("开始生成", "Generate")}
              {!toolGenerating && <span style={{ fontSize: 11, color: "var(--et-text-muted)", fontWeight: "700" }}>{imageCount * 150}{t("算力", " credits")}</span>}
            </button>
          </div>

          {/* Right Output Panel */}
          <div style={{ flex: 1, minHeight: isMobile ? 360 : undefined, background: tokens.bg, overflowY: "auto", padding: 24 }}>
            {toolImages.length === 0 && !toolGenerating ? (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12 }}>
                <svg width="48" height="48" fill="none" stroke={tokens.textAlpha(0.15)} strokeWidth="1.5" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" />
                </svg>
                <span style={{ fontSize: 14, color: tokens.textAlpha(0.3) }}>{t("暂无处理中的任务", "No active tasks")}</span>
                <span style={{ fontSize: 12, color: tokens.textAlpha(0.15) }}>{t("上传产品图片并点击开始生成", "Upload a product image and click Generate")}</span>
              </div>
            ) : toolGenerating ? (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  {[0, 1, 2].map((i) => (
                    <div key={i} style={{ width: 10, height: 10, borderRadius: "50%", background: tokens.accent, animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                  ))}
                </div>
                <span style={{ fontSize: 14, color: tokens.textAlpha(0.5) }}>{t("AI 正在生成图片...", "AI is generating images...")}</span>
              </div>
            ) : (
              <div>
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.5), marginBottom: 16 }}>{t(`生成结果 (${toolImages.length} 张)`, `Results (${toolImages.length})`)}</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
                  {toolImages.map((url, i) => (
                    <div key={i} style={{ borderRadius: 10, overflow: "hidden", position: "relative", border: `2px solid ${tokens.accent}` }}>
                      <img src={url} alt="Generated" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", display: "block" }} />
                      <button
                        type="button"
                        onClick={() => void handleToolDownload(url, i)}
                        disabled={toolDownloadingUrl === url}
                        style={{ position: "absolute", bottom: 8, right: 8, border: 0, cursor: toolDownloadingUrl === url ? "wait" : "pointer", background: tokens.accent, color: "var(--et-text)", fontSize: 11, padding: "4px 10px", borderRadius: 999, fontWeight: "700" }}
                      >
                        {toolDownloadingUrl === url ? t("下载中...", "Downloading...") : t("下载", "Download")}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Standard posterGeneration chat view
  return (
    <div style={{ minHeight: "100vh", background: tokens.bg, display: "flex", flexDirection: "column" }}>
      {/* Top Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "14px 24px",
          borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`,
          background: tokens.sidebar,
          flexShrink: 0,
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 style={{ fontSize: 16, fontWeight: "700", color: tokens.text, marginBottom: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t("Euhomy紧凑洗烘机详情", "Euhomy Compact Washer-Dryer Detail Page")}</h2>
          <span style={{ fontSize: 11, color: tokens.textAlpha(0.3) }}>ID: a3f7b2c1d4e5...</span>
        </div>
        {!isMobile && (
        <div style={{ display: "flex", gap: 8 }}>
          {[{ icon: "📝", label: t("新对话", "New Chat") }, { icon: "🕐", label: t("历史记录", "History") }, { icon: "⬇", label: t("收起", "Collapse") }].map((btn) => (
            <button
              key={btn.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "7px 12px",
                borderRadius: 999,
                border: `1px solid ${tokens.borderAlpha(0.1)}`,
                background: tokens.card,
                color: tokens.textAlpha(0.7),
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              <span>{btn.icon}</span>
              <span>{btn.label}</span>
            </button>
          ))}
        </div>
        )}
      </div>

      {/* Three Column Layout */}
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", flex: 1, overflow: isMobile ? "visible" : "hidden" }}>
        {/* Left Chat Panel */}
        <div
          ref={chatRef}
          style={{
            width: isMobile ? "100%" : 490,
            flexShrink: 0,
            borderRight: `1px solid ${tokens.borderAlpha(0.06)}`,
            padding: 20,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* Metadata Strip */}
          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              padding: "8px 12px",
              background: tokens.card,
              borderRadius: 8,
            }}
          >
            {[t("详情图", "Detail Page"), t("韩语", "Korean"), t("默认模型", "Default Model"), t("智能比例", "Smart Ratio")].map((tag, i) => (
              <span
                key={tag}
                style={{
                  fontSize: 11,
                  color: tokens.textAlpha(0.5),
                  paddingRight: i < 3 ? 8 : 0,
                  borderRight: i < 3 ? `1px solid ${tokens.borderAlpha(0.1)}` : "none",
                }}
              >
                {tag}
              </span>
            ))}
          </div>

          {/* User Message */}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <div
              style={{
                maxWidth: "80%",
                background: "var(--et-surface-2)",
                borderRadius: "16px 16px 4px 16px",
                padding: "12px 14px",
              }}
            >
              <p style={{ fontSize: 13, color: "var(--et-text)", lineHeight: 1.6 }}>
                {t("Euhomy紧凑洗烘机，超大容量2合1，主打节省空间，适合小户型使用", "Euhomy compact washer-dryer, 2-in-1 large capacity, space-saving, ideal for small homes")}
              </p>
              <div
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: 8,
                  background: "var(--et-surface-3)",
                  marginTop: 8,
                  marginLeft: "auto",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span style={{ fontSize: 20 }}>🖼</span>
              </div>
            </div>
          </div>

          {/* AI Response */}
          {messages.map((msg, i) => {
            if (msg.type === "ai") {
              return (
                <div key={i} style={{ background: tokens.card, borderRadius: 12, padding: 16, border: `1px solid ${tokens.borderAlpha(0.06)}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: "var(--et-accent)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <span style={{ fontSize: 11 }}>✦</span>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: "600", color: tokens.textAlpha(0.6) }}>{t("询问", "Inquiry")}</span>
                  </div>
                  <p style={{ fontSize: 13, color: tokens.textAlpha(0.75), lineHeight: 1.6, marginBottom: 14 }}>
                    {t("我了解您想要为 Euhomy 紧凑洗烘机创建详情图。请选择一个设计方向：", "I understand you want to create a detail page for the Euhomy compact washer-dryer. Please choose a design direction:")}
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {DESIGN_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => handleSelectOption(opt.id)}
                        disabled={selectedOption !== null}
                        style={{
                          padding: "12px 14px",
                          background: selectedOption === opt.id ? "var(--et-accent-soft)" : tokens.border,
                          border: `1px solid ${selectedOption === opt.id ? "var(--et-accent)" : tokens.borderAlpha(0.06)}`,
                          borderRadius: 8,
                          cursor: selectedOption !== null ? "default" : "pointer",
                          textAlign: "left",
                          transition: "background 0.15s, border-color 0.15s",
                        }}
                      >
                        <p style={{ fontSize: 13, fontWeight: "600", color: tokens.text, marginBottom: 4 }}>{opt.id}. {t(opt.title, opt.titleEn)}</p>
                        <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), lineHeight: 1.5 }}>{t(opt.desc, opt.descEn)}</p>
                      </button>
                    ))}
                  </div>
                  <p style={{ fontSize: 11, color: tokens.textAlpha(0.3), marginTop: 12, lineHeight: 1.5 }}>
                    {t("如果以上选项不完全符合，您也可以直接告诉我产品的具体特征或核心卖点。", "If none of these fully fit, you can also tell me the product's specific features or key selling points.")}
                  </p>
                </div>
              );
            }
            if (msg.type === "user") {
              return (
                <div key={i} style={{ display: "flex", justifyContent: "flex-end" }}>
                  <div
                    style={{
                      padding: "10px 14px",
                      background: "var(--et-surface-2)",
                      borderRadius: "14px 14px 4px 14px",
                    }}
                  >
                    <p style={{ fontSize: 13, color: "var(--et-text)" }}>{msg.content}</p>
                  </div>
                </div>
              );
            }
            if (msg.type === "gen") {
              return (
                <div key={i} style={{ background: tokens.card, borderRadius: 12, padding: 16, border: `1px solid ${tokens.borderAlpha(0.06)}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: "var(--et-accent)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <span style={{ fontSize: 11 }}>✦</span>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: "600", color: tokens.textAlpha(0.6) }}>{t("生成图片", "Generated Image")}</span>
                  </div>
                  {generatedImages.length > 0 ? (
                    <img
                      src={generatedImages[0]}
                      alt="Generated"
                      style={{ width: "100%", borderRadius: 10, display: "block" }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        height: 300,
                        borderRadius: 10,
                        background: OUTPUT_GRADS[0],
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>{t("生成的图片将在此展示", "Generated images will appear here")}</span>
                    </div>
                  )}
                  <button
                    style={{
                      width: "100%",
                      marginTop: 12,
                      padding: "12px 0",
                      borderRadius: 999,
                      background: "var(--et-accent)",
                      border: "none",
                      color: "var(--et-text)",
                      fontSize: 14,
                      fontWeight: "700",
                      cursor: "pointer",
                    }}
                  >
                    {t("做同款", "Make Similar")}
                  </button>
                </div>
              );
            }
            return null;
          })}

          {generating && (
            <div style={{ background: tokens.card, borderRadius: 12, padding: 16, border: `1px solid ${tokens.borderAlpha(0.06)}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    background: "var(--et-accent)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <span style={{ fontSize: 11 }}>✦</span>
                </div>
                <span style={{ fontSize: 13, color: tokens.textAlpha(0.6) }}>{t("正在生成图片...", "Generating image...")}</span>
              </div>
              <div style={{ display: "flex", gap: 4, marginTop: 10, paddingLeft: 32 }}>
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: tokens.accent,
                      animation: "pulse 1s ease-in-out infinite",
                      animationDelay: `${i * 0.2}s`,
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Center Workspace */}
        <div
          style={{
            flex: 1,
            background: tokens.bgDeep,
            display: isMobile ? "none" : "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {!generated && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
              <div style={{ opacity: 0.4 }}>
                <LogoMark size={56} />
              </div>
              <span style={{ fontSize: 13, color: tokens.textAlpha(0.2) }}>{t("选择设计方向后查看效果", "Pick a design direction to preview results")}</span>
            </div>
          )}
          {generated && (
            generatedImages.length > 0 ? (
              <img
                src={generatedImages[0]}
                alt="Generated"
                style={{
                  maxWidth: 480,
                  maxHeight: 480,
                  borderRadius: 16,
                  border: `1px solid ${tokens.borderAlpha(0.06)}`,
                  objectFit: "contain",
                  display: "block",
                }}
              />
            ) : (
              <div
                style={{
                  width: 480,
                  height: 480,
                  borderRadius: 16,
                  background: OUTPUT_GRADS[2],
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: `1px solid ${tokens.borderAlpha(0.06)}`,
                }}
              >
                <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>{t("已生成图片预览", "Generated image preview")}</span>
              </div>
            )
          )}
        </div>

        {/* Right Output Strip */}
        <div
          style={{
            width: 110,
            flexShrink: 0,
            borderLeft: `1px solid ${tokens.borderAlpha(0.06)}`,
            background: tokens.bg,
            overflowY: "auto",
            padding: "10px 8px",
            display: isMobile ? "none" : "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <p style={{ fontSize: 9, color: tokens.textAlpha(0.25), textAlign: "center", marginBottom: 4 }}>{t("生成结果", "Results")}</p>
          {generated &&
            generatedImages.map((url, i) => (
              <div
                key={i}
                style={{
                  width: "100%",
                  height: 90,
                  borderRadius: 6,
                  cursor: "pointer",
                  border: i === 0 ? "1px solid var(--et-accent)" : "1px solid transparent",
                  flexShrink: 0,
                  overflow: "hidden",
                }}
              >
                <img src={url} alt={`Result ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

export default function PosterGenerationPage() {
  const { t } = useI18n();
  const { tokens } = useTheme();
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: tokens.bg, display: "flex", alignItems: "center", justifyContent: "center" }}><span style={{ color: tokens.textAlpha(0.3) }}>{t("加载中...", "Loading...")}</span></div>}>
      <PosterGenerationContent />
    </Suspense>
  );
}
