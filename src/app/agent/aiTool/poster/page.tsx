"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

const POSTER_STYLES = [
  { id: "ecommerce", zh: "电商主图", en: "E-commerce Hero", ratio: "4:5" },
  { id: "promo", zh: "促销海报", en: "Promo Poster", ratio: "4:5" },
  { id: "new", zh: "新品上新", en: "New Launch", ratio: "4:5" },
  { id: "story", zh: "品牌氛围", en: "Brand Story", ratio: "9:16" },
];

const POSTER_STYLE_GUIDANCE: Record<string, string> = {
  ecommerce: "高级电商主图，像品牌 KV，不要低价促销感，强调产品主体、材质光泽、品牌标题和有设计感的背景层次。",
  promo: "轻促销海报，保留设计感和呼吸感，只做克制的氛围强化，加入少量视觉层次但不出现杂乱贴纸。",
  new: "新品上新海报，突出首发感、洁净感和新品记忆点，用更现代的版式、辅助图形和留白。",
  story: "品牌氛围海报，偏 editorial 和 campaign 视觉，强调情绪、镜头感、叙事元素和品牌质感。",
};

type ApiPayload = {
  expandedPrompt?: unknown;
  imageUrl?: unknown;
  error?: unknown;
};

async function readJsonSafe(res: Response): Promise<ApiPayload> {
  try {
    return (await res.json()) as ApiPayload;
  } catch {
    return {};
  }
}

export default function PosterToolPage() {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const CARD = useMemo(() => ({
    background: tokens.sidebar,
    border: `1px solid ${tokens.borderAlpha(0.07)}`,
    borderRadius: 16,
  }), [tokens]);

  const [brief, setBrief] = useState("");
  const [styleId, setStyleId] = useState("ecommerce");
  const [preview, setPreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [results, setResults] = useState<string[]>([]);
  const [optimizedPrompt, setOptimizedPrompt] = useState("");
  const [optimizing, setOptimizing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedStyle = POSTER_STYLES.find((item) => item.id === styleId) ?? POSTER_STYLES[0];
  const trimmedBrief = brief.trim();
  const canOptimize = trimmedBrief.length >= 2;

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setNotice(null);
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.url) setImageUrl(data.url);
      else setError(t("上传失败", "Upload failed"));
    } catch {
      setError(t("上传失败", "Upload failed"));
    } finally {
      setUploading(false);
    }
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

  const basePrompt = useMemo(() => {
    return [
      "请生成一张高级、简洁、适合直接商用的 AI 海报，不要做成廉价卖货图。",
      `海报类型：${selectedStyle.zh}`,
      `用户需求：${trimmedBrief || "未填写"}`,
      imageUrl ? "需要结合上传的产品图进行设计，尽量保留主体，不要过度改坏产品原貌。" : "没有参考图时，请直接完成完整海报设计。",
      `视觉方向：${POSTER_STYLE_GUIDANCE[selectedStyle.id] ?? POSTER_STYLE_GUIDANCE.ecommerce}`,
      "构图要求：不要让产品怼满整个画面，产品主体约占画面的 40% 到 55%，必须留出标题区、呼吸区和背景层次。",
      "画面要求：除了主体产品，还要加入 2 到 4 个辅助视觉元素，例如水波纹、雾气、几何体、材质切片、悬浮微粒、光斑、反射面、平台、液体轨迹、功能符号，用来形成前中后景层次。",
      "背景要求：背景不能太空，也不能纯白一片，要有柔和渐变、局部高光、材质纹理或场景氛围，让海报更完整。",
      "文案要求：只保留一句强主标题和一小句辅助说明，文案像品牌海报的排版占位，不要价格标签、满减贴纸、直播间口号、大段卖点堆砌。",
      "审美要求：更像灵感海报、品牌概念图、创意 campaign 视觉，而不是传统卖货详情图；参考专业模板强调清晰信息层级、品牌字体与留白平衡，同时借鉴高概念创意海报的超现实构图和视觉张力。",
      "风格参考：接近灵感型创作平台和品牌海报模板常见的大视觉预览海报，强调氛围、材质、镜头感、辅助元素与商业完成度。",
    ].join("\n");
  }, [imageUrl, selectedStyle.id, selectedStyle.zh, trimmedBrief]);

  const handleOptimizePrompt = useCallback(async () => {
    if (!canOptimize || optimizing) return;
    setOptimizing(true);
    setError(null);
    setNotice(null);
    const fallbackPrompt = basePrompt;
    try {
      const optimizeRes = await fetch("/api/expand-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userInput: basePrompt,
          deliverable: "海报生成",
          platform: "电商",
          style: selectedStyle.zh,
          ratio: selectedStyle.ratio,
          hasReferenceImage: Boolean(imageUrl),
          imageUrl,
          billPromptOptimize: false,
        }),
      });
      const optimizeData = await readJsonSafe(optimizeRes);
      const finalPrompt = optimizeRes.ok && typeof optimizeData.expandedPrompt === "string" && optimizeData.expandedPrompt.trim()
        ? optimizeData.expandedPrompt.trim()
        : fallbackPrompt;
      if (!optimizeRes.ok) {
        setNotice(t("基础提示词已准备好，可以直接生成海报；如需更精细文案，可稍后重新优化。", "The base prompt is ready. You can generate posters now, or re-optimize later for a more refined prompt."));
      }
      setBrief(finalPrompt);
      setOptimizedPrompt(finalPrompt);
    } catch {
      setBrief(fallbackPrompt);
      setOptimizedPrompt(fallbackPrompt);
      setNotice(t("基础提示词已准备好，可以直接生成海报；如需更精细文案，可稍后重新优化。", "The base prompt is ready. You can generate posters now, or re-optimize later for a more refined prompt."));
    } finally {
      setOptimizing(false);
    }
  }, [basePrompt, canOptimize, imageUrl, optimizing, selectedStyle.ratio, selectedStyle.zh, t]);

  const handleGenerate = useCallback(async () => {
    if (!canOptimize || loading || !optimizedPrompt.trim()) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const finalPrompt = optimizedPrompt.trim();
      const created: string[] = [];
      let lastGenerateError = "";
      for (let index = 0; index < 2; index += 1) {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: finalPrompt, imageUrl, ratio: selectedStyle.ratio }),
        });
        const data = await readJsonSafe(res);
        if (res.ok && data?.imageUrl && typeof data.imageUrl === "string") {
          created.push(data.imageUrl);
        } else {
          lastGenerateError = typeof data?.error === "string" && data.error
            ? data.error
            : t("生成请求失败，请稍后重试", "Generation request failed, please retry");
        }
      }
      if (created.length === 0) {
        setError(lastGenerateError || t("生成失败，请稍后重试", "Generation failed, please retry"));
        return;
      }
      setResults(created);
      await saveAiToolGeneration({
        thumbnailUrl: created[0],
        mediaType: "image",
        promptPreview: `${trimmedBrief.slice(0, 30)} 海报生成`,
        images: created,
        context: JSON.stringify({
          surface: "agent-aiTool-poster",
          styleId,
          ratio: selectedStyle.ratio,
          brief: trimmedBrief,
          optimizedPrompt: finalPrompt,
        }),
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [canOptimize, imageUrl, loading, optimizedPrompt, selectedStyle.ratio, styleId, t, trimmedBrief]);

  const handleDownload = useCallback(async (url: string, index: number) => {
    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl: url, format: "jpg", quality: 95 }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `poster-${index + 1}.jpg`;
    a.click();
  }, []);

  return (
    <div className="ai-tool-surface" style={{ minHeight: "100vh", background: tokens.bg, ...FONT }}>
      <div style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, padding: isMobile ? "12px 16px" : "14px 24px", display: "flex", alignItems: "center", gap: isMobile ? 10 : 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: tokens.textAlpha(0.45), textDecoration: "none", fontSize: 13, padding: "4px 0", flexShrink: 0 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          {t("全部工具", "All Tools")}
        </Link>
        <span style={{ color: tokens.textAlpha(0.15) }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("海报生成", "Poster Design")}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>{t("一句话需求就能快速出海报", "Create posters from a single simple brief")}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "380px minmax(0, 1fr)", gap: 24, padding: isMobile ? "16px 16px 84px" : 24 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ ...CARD, padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{t("可选上传产品图", "Optional product image")}</p>
              <button onClick={openFilePicker} style={{ border: "none", background: "transparent", color: tokens.accentSoft, cursor: "pointer", fontSize: 12 }}>
                {preview ? t("更换图片", "Change") : t("上传图片", "Upload")}
              </button>
            </div>
            <div onClick={openFilePicker} style={{ borderRadius: 14, border: `1px dashed ${tokens.borderAlpha(0.14)}`, background: tokens.textAlpha(0.03), minHeight: 150, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", cursor: "pointer" }}>
              {preview ? (
                <img src={preview} alt="poster upload" style={{ width: "100%", height: 150, objectFit: "contain" }} />
              ) : (
                <div style={{ textAlign: "center", padding: 18 }}>
                  <div style={{ width: 54, height: 54, borderRadius: 18, background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px" }}>
                    <svg width="24" height="24" fill="none" stroke="#6366f1" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" /></svg>
                  </div>
                  <p style={{ fontSize: 13, color: tokens.textAlpha(0.58), marginBottom: 4 }}>{t("有产品图会更像电商海报", "A product image gives stronger commerce results")}</p>
                  <p style={{ fontSize: 11, color: tokens.textAlpha(0.26) }}>{t("没有也可以直接生成", "You can also generate without one")}</p>
                </div>
              )}
            </div>
          </div>

          <div style={{ ...CARD, padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 10 }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{t("一句话描述你要的海报", "Describe the poster in one brief")}</p>
              {optimizedPrompt ? (
                <span style={{ padding: "6px 10px", borderRadius: 999, background: "var(--et-accent-soft)", color: tokens.accentSoft, fontSize: 11, fontWeight: 700 }}>
                  {t("AI 已优化", "AI Optimized")}
                </span>
              ) : null}
            </div>
            <textarea
              value={optimizedPrompt || brief}
              onChange={(e) => {
                if (optimizedPrompt) {
                  setBrief(e.target.value);
                  setOptimizedPrompt(e.target.value);
                } else {
                  setBrief(e.target.value);
                }
              }}
              rows={optimizedPrompt ? 10 : 6}
              placeholder={t("例如：给一款洁面产品做新品海报，画面高级一点，突出温和清洁和细腻泡沫", "e.g. Create a premium launch poster for a cleanser, highlighting gentle cleansing and creamy foam")}
              style={{ width: "100%", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.09)}`, borderRadius: 12, color: tokens.text, padding: "12px 14px", fontSize: 13, outline: "none", resize: "none", boxSizing: "border-box" }}
            />
            <p style={{ fontSize: 11, color: tokens.textAlpha(0.28), marginTop: 8 }}>
              {optimizedPrompt
                ? t("这里已经替换成 AI 优化后的版本，你可以直接在这个框里继续改。", "The textarea now contains the AI-optimized version, and you can continue editing it here.")
                : t("写产品、卖点、风格中的任意几个点就够了，2-3 个关键词也能先试", "Just mention product, selling points, or style — even 2-3 keywords are enough to start")}
            </p>
          </div>

          <div style={{ ...CARD, padding: 16 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 10 }}>{t("快速选一种类型", "Pick a quick type")}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              {POSTER_STYLES.map((style) => (
                <button
                  key={style.id}
                  aria-pressed={styleId === style.id}
                  onClick={() => {
                    setStyleId(style.id);
                    setOptimizedPrompt("");
                    setNotice(null);
                  }}
                  style={{ padding: "10px 12px", borderRadius: 12, textAlign: "left", border: `1px solid ${styleId === style.id ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, background: styleId === style.id ? "var(--et-accent-soft)" : tokens.textAlpha(0.04), color: styleId === style.id ? tokens.accentSoft : tokens.textAlpha(0.6), cursor: "pointer" }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{t(style.zh, style.en)}</div>
                </button>
              ))}
            </div>
          </div>

          {uploading && <div style={{ fontSize: 12, color: "var(--et-accent)" }}>{t("上传中...", "Uploading...")}</div>}
          {notice && <div style={{ fontSize: 12, color: tokens.accentSoft, background: "var(--et-accent-soft)", borderRadius: 10, padding: "10px 12px" }}>{notice}</div>}
          {error && <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.1)", borderRadius: 10, padding: "10px 12px" }}>{error}</div>}
          {!optimizedPrompt ? (
            <div style={{ fontSize: 11, color: tokens.textAlpha(0.34) }}>
              {t("先优化提示词，再确认生成海报。", "First optimize the prompt, then confirm to generate posters.")}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: tokens.textAlpha(0.34) }}>
              {t("优化后的内容可以继续改，确认后再生成。", "You can still edit the optimized prompt before generating.")}
            </div>
          )}

          {!optimizedPrompt ? (
            <button className="ai-tool-button-primary" onClick={handleOptimizePrompt} disabled={!canOptimize || optimizing || uploading} style={{ padding: "14px 0", background: (!canOptimize || optimizing || uploading) ? "var(--et-accent-soft)" : "var(--et-accent)", border: "none", borderRadius: 12, color: (!canOptimize || optimizing || uploading) ? tokens.textAlpha(0.35) : "var(--et-text)", fontSize: 14, fontWeight: 800, cursor: (!canOptimize || optimizing || uploading) ? "not-allowed" : "pointer" }}>
              {optimizing ? t("优化提示词中...", "Optimizing Prompt...") : t("优化提示词", "Optimize Prompt")}
            </button>
          ) : (
            <button className="ai-tool-button-primary" onClick={handleGenerate} disabled={loading || uploading || !optimizedPrompt.trim()} style={{ padding: "14px 0", background: (loading || uploading || !optimizedPrompt.trim()) ? "var(--et-accent-soft)" : "var(--et-accent)", border: "none", borderRadius: 12, color: (loading || uploading || !optimizedPrompt.trim()) ? tokens.textAlpha(0.35) : "var(--et-text)", fontSize: 14, fontWeight: 800, cursor: (loading || uploading || !optimizedPrompt.trim()) ? "not-allowed" : "pointer" }}>
              {loading ? t("生成海报中...", "Designing Posters...") : t("生成海报", "Generate Posters")}
            </button>
          )}
          {optimizedPrompt ? (
            <button onClick={() => setOptimizedPrompt("")} disabled={loading} style={{ padding: "11px 0", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 12, color: tokens.textAlpha(0.58), fontSize: 13, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer" }}>
              {t("重新优化提示词", "Re-optimize Prompt")}
            </button>
          ) : null}
        </div>

        <div style={{ display: "grid", gap: 16 }}>
          <div style={{ ...CARD, padding: 18, minHeight: isMobile ? 300 : 320 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div>
                <p style={{ fontSize: 18, fontWeight: 800, color: tokens.text }}>{t("海报方案预览", "Poster Concepts")}</p>
                <p style={{ fontSize: 12, color: tokens.textAlpha(0.38), marginTop: 4 }}>{t("更偏灵感海报和品牌视觉，不走低价卖货风", "More inspiration-led and brand-led, less like a low-cost sales poster")}</p>
              </div>
              <div style={{ padding: "8px 12px", borderRadius: 999, background: tokens.textAlpha(0.05), color: tokens.textAlpha(0.48), fontSize: 12 }}>{selectedStyle.zh}</div>
            </div>
            {results.length === 0 && !loading ? (
              <div style={{ minHeight: isMobile ? 220 : 240, borderRadius: 18, background: "linear-gradient(135deg, rgba(99,102,241,0.08), rgba(249,115,22,0.08))", border: `1px dashed ${tokens.borderAlpha(0.12)}`, display: "flex", alignItems: "center", justifyContent: "center", padding: isMobile ? 20 : 28 }}>
                <div style={{ width: "100%", maxWidth: 520, display: "grid", gap: 18, justifyItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 18 }}>
                    <div style={{ width: isMobile ? 88 : 104, aspectRatio: "4 / 5", borderRadius: 18, background: "linear-gradient(180deg, rgba(255,255,255,0.88), rgba(255,255,255,0.38))", border: `1px solid ${tokens.borderAlpha(0.08)}`, boxShadow: "0 20px 50px rgba(99,102,241,0.08)", padding: 10, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                      <div style={{ width: "58%", height: 8, borderRadius: 999, background: "rgba(99,102,241,0.18)" }} />
                      <div style={{ width: "100%", height: "58%", borderRadius: 12, background: "linear-gradient(135deg, rgba(99,102,241,0.16), rgba(255,255,255,0.55))" }} />
                      <div style={{ display: "grid", gap: 6 }}>
                        <div style={{ width: "72%", height: 8, borderRadius: 999, background: "rgba(15,23,42,0.12)" }} />
                        <div style={{ width: "50%", height: 8, borderRadius: 999, background: "rgba(15,23,42,0.08)" }} />
                      </div>
                    </div>
                    <div style={{ width: isMobile ? 104 : 126, aspectRatio: "4 / 5", borderRadius: 20, background: "linear-gradient(180deg, rgba(255,255,255,0.96), rgba(255,255,255,0.52))", border: `1px solid ${tokens.borderAlpha(0.08)}`, boxShadow: "0 24px 60px rgba(15,23,42,0.12)", padding: 12, display: "flex", flexDirection: "column", justifyContent: "space-between", transform: "translateY(8px)" }}>
                      <div style={{ display: "grid", gap: 6 }}>
                        <div style={{ width: "62%", height: 9, borderRadius: 999, background: "rgba(99,102,241,0.22)" }} />
                        <div style={{ width: "42%", height: 9, borderRadius: 999, background: "rgba(249,115,22,0.12)" }} />
                      </div>
                      <div style={{ width: "100%", height: "54%", borderRadius: 14, background: "linear-gradient(135deg, rgba(99,102,241,0.22), rgba(249,115,22,0.12), rgba(255,255,255,0.52))" }} />
                      <div style={{ display: "grid", gap: 6 }}>
                        <div style={{ width: "80%", height: 9, borderRadius: 999, background: "rgba(15,23,42,0.14)" }} />
                        <div style={{ width: "56%", height: 9, borderRadius: 999, background: "rgba(15,23,42,0.08)" }} />
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <p style={{ fontSize: 14, color: tokens.textAlpha(0.5), marginBottom: 6 }}>{t("输入需求后，这里会生成更偏品牌感的海报预览", "Once you enter a brief, brand-led poster previews will appear here")}</p>
                    <p style={{ fontSize: 12, color: tokens.textAlpha(0.26) }}>{t("展示会更接近创意海报版式，而不是大段促销信息堆叠", "The layout will feel closer to creative posters than dense promotional graphics")}</p>
                  </div>
                </div>
              </div>
            ) : null}
            {loading ? (
              <div style={{ minHeight: 160, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ textAlign: "center" }}>
                  <div style={{ width: 48, height: 48, borderRadius: "50%", border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
                  <p style={{ color: tokens.textAlpha(0.5), fontSize: 13 }}>{t("AI 正在排版海报...", "AI is composing the posters...")}</p>
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                </div>
              </div>
            ) : null}
          </div>

          {results.length > 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 420px))", justifyContent: isMobile ? "stretch" : "start", gap: 18 }}>
              {results.map((item, index) => (
                <div key={item} style={{ ...CARD, overflow: "hidden", width: "100%" }}>
                  <div style={{ aspectRatio: selectedStyle.ratio === "9:16" ? "9 / 16" : "4 / 5", background: tokens.textAlpha(0.03) }}>
                    <img src={item} alt={`poster-${index + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  </div>
                  <div style={{ padding: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{`${t("海报方案", "Poster")} ${index + 1}`}</div>
                      <div style={{ fontSize: 11, color: tokens.textAlpha(0.35), marginTop: 4 }}>{(optimizedPrompt || brief).slice(0, 26) || selectedStyle.zh}</div>
                    </div>
                    <button className="ai-tool-button-primary" onClick={() => handleDownload(item, index)} style={{ padding: "8px 14px", borderRadius: 10, border: "none", background: "var(--et-accent)", color: "var(--et-text)", cursor: "pointer", fontSize: 12, fontWeight: 700 }}>
                      {t("下载", "Download")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }} />
    </div>
  );
}
