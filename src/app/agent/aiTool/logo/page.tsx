"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { saveAiToolGeneration } from "@/lib/ai-tool-save";

const FONT = { fontFamily: "'Noto Sans SC', sans-serif" };

const LOGO_STYLES = [
  { id: "minimal", zh: "极简现代", en: "Minimal Modern" },
  { id: "luxury", zh: "高端轻奢", en: "Luxury Premium" },
  { id: "tech", zh: "科技未来", en: "Tech Forward" },
  { id: "cute", zh: "亲和可爱", en: "Friendly Cute" },
];

const INDUSTRIES = ["美妆护肤", "数码科技", "家居生活", "餐饮咖啡", "服饰箱包", "教育服务"];
const COLOR_SCHEMES = ["深蓝银灰", "黑金高级", "奶油米白", "橙红活力", "青绿自然", "紫蓝未来"];
const SYMBOL_HINTS = [
  "字母组合与几何切角",
  "月牙与柔和光晕",
  "叶片与自然生长线条",
  "盾牌与徽章结构",
  "抽象星芒与能量线",
  "圆环与连接节点",
  "丝带弧线与流动感",
  "山峰与上升轮廓",
];

export default function LogoToolPage() {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const CARD = useMemo(() => ({
    background: tokens.sidebar,
    border: `1px solid ${tokens.borderAlpha(0.07)}`,
    borderRadius: 16,
  }), [tokens]);

  const [brandName, setBrandName] = useState("");
  const [slogan, setSlogan] = useState("");
  const [industry, setIndustry] = useState("美妆护肤");
  const [styleId, setStyleId] = useState("minimal");
  const [colorScheme, setColorScheme] = useState("深蓝银灰");
  const [symbolHint, setSymbolHint] = useState(SYMBOL_HINTS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<string[]>([]);

  const selectedStyle = LOGO_STYLES.find((item) => item.id === styleId) ?? LOGO_STYLES[0];
  const canGenerate = brandName.trim() && industry.trim();

  const prompt = useMemo(() => {
    return [
      `请设计一组品牌 Logo 方案，适合商用展示。`,
      `品牌名：${brandName.trim() || "未填写"}`,
      `品牌标语：${slogan.trim() || "无"}`,
      `所属行业：${industry}`,
      `目标风格：${selectedStyle.zh}`,
      `主色倾向：${colorScheme}`,
      `图形提示：${symbolHint}`,
      `设计要求：干净、简洁、品牌识别度高，像美图设计师那种规范化 Logo 提案，输出适合放在品牌手册和包装上的标志。`,
      `构图要求：尽量留白，提供清晰图标与品牌字标的组合，不要出现杂乱场景。`,
    ].join("\n");
  }, [brandName, colorScheme, industry, selectedStyle.zh, slogan, symbolHint]);

  const handleGenerate = useCallback(async () => {
    if (!canGenerate || loading) return;
    setLoading(true);
    setError(null);
    try {
      const created: string[] = [];
      for (let index = 0; index < 4; index += 1) {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, ratio: "1:1" }),
        });
        const data = await res.json();
        if (data.imageUrl) created.push(data.imageUrl);
      }
      if (created.length === 0) {
        setError(t("生成失败，请稍后重试", "Generation failed, please retry"));
        return;
      }
      setResults(created);
      await saveAiToolGeneration({
        thumbnailUrl: created[0],
        mediaType: "image",
        promptPreview: `${brandName} Logo 制作`,
        images: created,
        context: JSON.stringify({
          surface: "agent-aiTool-logo",
          styleId,
          industry,
          colorScheme,
          symbolHint,
        }),
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [brandName, canGenerate, colorScheme, industry, loading, prompt, styleId, symbolHint, t]);

  const handleDownload = useCallback(async (url: string, index: number) => {
    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl: url, format: "png", quality: 100 }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `logo-${index + 1}.png`;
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
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("Logo 制作", "Logo Maker")}</span>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.35), marginLeft: 4, display: isMobile ? "none" : "inline" }}>{t("输入品牌信息，快速得到 Logo 提案", "Generate logo directions from a structured brief")}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "390px 1fr", gap: 24, padding: isMobile ? "16px 16px 84px" : 24 }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div style={{ ...CARD, padding: 16, display: "grid", gap: 12 }}>
            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 12, color: tokens.textAlpha(0.52) }}>{t("品牌名", "Brand Name")}</span>
              <input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder={t("例如：Lunara", "e.g. Lunara")} style={{ width: "100%", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.09)}`, borderRadius: 10, color: tokens.text, padding: "10px 12px", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 12, color: tokens.textAlpha(0.52) }}>{t("品牌标语", "Slogan")}</span>
              <input value={slogan} onChange={(e) => setSlogan(e.target.value)} placeholder={t("例如：Skin First, Glow Forward", "e.g. Skin First, Glow Forward")} style={{ width: "100%", background: tokens.textAlpha(0.04), border: `1px solid ${tokens.borderAlpha(0.09)}`, borderRadius: 10, color: tokens.text, padding: "10px 12px", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 12, color: tokens.textAlpha(0.52) }}>{t("图形提示", "Symbol Hint")}</span>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                {SYMBOL_HINTS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={symbolHint === item}
                    onClick={() => setSymbolHint(item)}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 12,
                      textAlign: "left",
                      border: `1px solid ${symbolHint === item ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`,
                      background: symbolHint === item ? "var(--et-accent-soft)" : tokens.textAlpha(0.04),
                      color: symbolHint === item ? tokens.accentSoft : tokens.textAlpha(0.6),
                      cursor: "pointer",
                      fontSize: 12,
                      lineHeight: 1.45,
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 11, color: tokens.textAlpha(0.35) }}>
                {t("选择一个更贴近品牌识别的图形方向", "Pick one graphic direction that best matches the brand")}
              </span>
            </label>
          </div>

          <div style={{ ...CARD, padding: 16 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 10 }}>{t("行业方向", "Industry")}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {INDUSTRIES.map((item) => (
                <button key={item} aria-pressed={industry === item} onClick={() => setIndustry(item)} style={{ padding: "8px 12px", borderRadius: 999, border: `1px solid ${industry === item ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, background: industry === item ? "var(--et-accent-soft)" : tokens.textAlpha(0.04), color: industry === item ? tokens.accentSoft : tokens.textAlpha(0.56), cursor: "pointer", fontSize: 12 }}>
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div style={{ ...CARD, padding: 16 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 10 }}>{t("品牌风格", "Brand Style")}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              {LOGO_STYLES.map((style) => (
                <button key={style.id} aria-pressed={styleId === style.id} onClick={() => setStyleId(style.id)} style={{ padding: "10px 12px", borderRadius: 12, textAlign: "left", border: `1px solid ${styleId === style.id ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, background: styleId === style.id ? "var(--et-accent-soft)" : tokens.textAlpha(0.04), color: styleId === style.id ? tokens.accentSoft : tokens.textAlpha(0.6), cursor: "pointer" }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{t(style.zh, style.en)}</div>
                </button>
              ))}
            </div>
          </div>

          <div style={{ ...CARD, padding: 16 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 10 }}>{t("配色倾向", "Color Scheme")}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {COLOR_SCHEMES.map((item) => (
                <button key={item} aria-pressed={colorScheme === item} onClick={() => setColorScheme(item)} style={{ padding: "8px 12px", borderRadius: 999, border: `1px solid ${colorScheme === item ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`, background: colorScheme === item ? "var(--et-accent-soft)" : tokens.textAlpha(0.04), color: colorScheme === item ? tokens.accentSoft : tokens.textAlpha(0.56), cursor: "pointer", fontSize: 12 }}>
                  {item}
                </button>
              ))}
            </div>
          </div>

          {error && <div style={{ fontSize: 12, color: "#ef4444", background: "rgba(239,68,68,0.1)", borderRadius: 10, padding: "10px 12px" }}>{error}</div>}

          <button className="ai-tool-button-primary" onClick={handleGenerate} disabled={!canGenerate || loading} style={{ padding: "14px 0", background: (!canGenerate || loading) ? "var(--et-accent-soft)" : "var(--et-accent)", border: "none", borderRadius: 12, color: (!canGenerate || loading) ? tokens.textAlpha(0.35) : "var(--et-text)", fontSize: 14, fontWeight: 800, cursor: (!canGenerate || loading) ? "not-allowed" : "pointer" }}>
            {loading ? t("生成 Logo 中...", "Generating Logos...") : t("开始制作 Logo", "Generate Logos")}
          </button>
        </div>

        <div style={{ display: "grid", gap: 16 }}>
          <div style={{ ...CARD, padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div>
                <p style={{ fontSize: 18, fontWeight: 800, color: tokens.text }}>{t("Logo 提案板", "Logo Board")}</p>
                <p style={{ fontSize: 12, color: tokens.textAlpha(0.38), marginTop: 4 }}>{t("更像品牌设计初稿，而不是普通图像", "Closer to a brand design pitch than a generic image")}</p>
              </div>
              <div style={{ padding: "8px 12px", borderRadius: 999, background: tokens.textAlpha(0.05), color: tokens.textAlpha(0.48), fontSize: 12 }}>{selectedStyle.zh}</div>
            </div>

            {results.length === 0 && !loading ? (
              <div style={{ minHeight: isMobile ? 220 : 180, borderRadius: 18, background: "linear-gradient(135deg, rgba(99,102,241,0.08), rgba(14,165,233,0.08))", border: `1px dashed ${tokens.borderAlpha(0.12)}`, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
                <div>
                  <div style={{ width: 74, height: 74, margin: "0 auto 16px", borderRadius: 24, background: "rgba(99,102,241,0.14)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <svg width="36" height="36" fill="none" stroke="#6366f1" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M4 12l8-8 8 8-8 8-8-8Z" /><path d="M12 4v16" /></svg>
                  </div>
                  <p style={{ fontSize: 14, color: tokens.textAlpha(0.45), marginBottom: 6 }}>{t("填写品牌信息后，将返回 4 款 Logo 方向", "Fill the brief to get 4 logo directions")}</p>
                  <p style={{ fontSize: 12, color: tokens.textAlpha(0.24) }}>{t("适合品牌提案、包装初稿、项目灵感筛选", "Good for brand pitches, packaging drafts and creative exploration")}</p>
                </div>
              </div>
            ) : null}

            {loading ? (
              <div style={{ minHeight: 180, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ textAlign: "center" }}>
                  <div style={{ width: 48, height: 48, borderRadius: "50%", border: "3px solid var(--et-accent-soft)", borderTopColor: "var(--et-accent)", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
                  <p style={{ color: tokens.textAlpha(0.5), fontSize: 13 }}>{t("AI 正在绘制 Logo 提案...", "AI is sketching logo concepts...")}</p>
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                </div>
              </div>
            ) : null}
          </div>

          {results.length > 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 16 }}>
              {results.map((item, index) => (
                <div key={item} style={{ ...CARD, overflow: "hidden" }}>
                  <div style={{ aspectRatio: "1 / 1", background: "linear-gradient(135deg, rgba(255,255,255,0.02), rgba(99,102,241,0.08))", padding: 14 }}>
                    <img src={item} alt={`logo-${index + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 14, display: "block" }} />
                  </div>
                  <div style={{ padding: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{`${brandName || t("品牌", "Brand")} ${index + 1}`}</div>
                      <div style={{ fontSize: 11, color: tokens.textAlpha(0.35), marginTop: 4 }}>{industry}</div>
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
    </div>
  );
}
