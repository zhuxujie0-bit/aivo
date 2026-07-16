"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import type { Generation } from "@/lib/generations";

type TimeFilter = "all" | "today" | "7d" | "30d";
type AssetTab = "creative" | "aiTool" | "digitalHuman" | "clip";
type CreativeFilter = "image" | "video";
type AiToolFilter =
  | "all"
  | "viralImage"
  | "viralVideo"
  | "cutout"
  | "upscale"
  | "enhance"
  | "scene"
  | "recolor"
  | "poster"
  | "logo"
  | "translate";

const LOCAL_CLIP_GENERATIONS_KEY = "engintel:local-clip-generations:v1";

function isGeneration(value: unknown): value is Generation {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Generation>;
  return (
    typeof item.id === "string" &&
    (item.media_type === "image" || item.media_type === "video") &&
    typeof item.prompt_preview === "string" &&
    typeof item.created_at === "string" &&
    Array.isArray(item.images)
  );
}

function loadLocalClipGenerations(): Generation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CLIP_GENERATIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isGeneration) : [];
  } catch {
    return [];
  }
}

function generationKey(item: Generation): string {
  return item.video_url || item.images[0] || item.id;
}

function mergeGenerations(serverItems: Generation[], localItems: Generation[]): Generation[] {
  const seen = new Set<string>();
  return [...localItems, ...serverItems].filter((item) => {
    const key = generationKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const day = 86400000;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < day) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 2 * day) return "昨天";
  if (diff < 7 * day) return `${Math.floor(diff / day)}天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function parseContext(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function generationSurface(item: Generation): string {
  const raw = item.context.trim();
  // Keep completed records from the first viral-image release visible.
  if (raw === "viral-image") return "agent-aiTool-viral-image";
  if (raw === "viral-video") return "agent-aiTool-viral-video";
  const ctx = parseContext(raw);
  const surface = ctx?.surface;
  return typeof surface === "string" ? surface : "";
}

function isAiToolGeneration(item: Generation): boolean {
  return generationSurface(item).startsWith("agent-aiTool-");
}

function isClipGeneration(item: Generation): boolean {
  const surface = generationSurface(item);
  if (surface === "agent-clip") return true;
  const ctx = parseContext(item.context);
  const type = ctx?.type;
  return (
    item.media_type === "video" &&
    (typeof type === "string" && type.startsWith("local-openai-")) ||
    item.id.startsWith("local-openai-clip-")
  );
}

function isDigitalHumanGeneration(item: Generation): boolean {
  if (item.media_type !== "video") return false;
  if (isClipGeneration(item)) return false;
  const preview = item.prompt_preview || "";
  const ctx = parseContext(item.context);
  return (
    /口播对口型|图片数字人|数字人/i.test(preview) ||
    generationSurface(item) === "agent-spokesperson" ||
    ctx?.workflow === "spokesperson" ||
    ctx?.type === "hotel-promo"
  );
}

function aiToolFilterOf(item: Generation): AiToolFilter | null {
  const surface = generationSurface(item);
  switch (surface) {
    case "agent-aiTool-viral-image": return "viralImage";
    case "agent-aiTool-viral-video": return "viralVideo";
    case "agent-aiTool-cutout": return "cutout";
    case "agent-aiTool-upscale": return "upscale";
    case "agent-aiTool-enhance": return "enhance";
    case "agent-aiTool-scene": return "scene";
    case "agent-aiTool-recolor": return "recolor";
    case "agent-aiTool-poster": return "poster";
    case "agent-aiTool-logo": return "logo";
    case "agent-aiTool-product-image-translate":
    case "agent-aiTool-translate": return "translate";
    default: return null;
  }
}

function generationBucket(item: Generation): AssetTab {
  if (isAiToolGeneration(item)) return "aiTool";
  if (isClipGeneration(item)) return "clip";
  if (isDigitalHumanGeneration(item)) return "digitalHuman";
  return "creative";
}

export default function AssetPage() {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<AssetTab>("creative");
  const [creativeFilter, setCreativeFilter] = useState<CreativeFilter>("image");
  const [aiToolFilter, setAiToolFilter] = useState<AiToolFilter>("all");
  const [search, setSearch] = useState("");
  const [generations, setGenerations] = useState<Generation[]>([]);
  // Layered load: paint the cached (per-browser) list instantly, then sync the
  // authoritative per-account list down from the server and overwrite.
  const refresh = useCallback(() => {
    setGenerations(loadLocalClipGenerations());
    fetch("/api/generations")
      .then((res) => (res.ok ? res.json() : { generations: [] }))
      .then((data) => {
        const serverItems = Array.isArray(data.generations) ? data.generations : [];
        setGenerations(mergeGenerations(serverItems, loadLocalClipGenerations()));
      })
      .catch(() => setGenerations(loadLocalClipGenerations()));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);

  // Close the time-filter dropdown on any outside click
  useEffect(() => {
    if (!filterOpen) return;
    const close = () => setFilterOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [filterOpen]);

  const timeOptions: { value: TimeFilter; zh: string; en: string }[] = [
    { value: "all", zh: "全部", en: "All" },
    { value: "today", zh: "今天", en: "Today" },
    { value: "7d", zh: "最近7天", en: "Last 7 days" },
    { value: "30d", zh: "最近30天", en: "Last 30 days" },
  ];

  // Cutoff timestamp for the active time filter (null = no time predicate)
  const timeCutoff = (() => {
    if (timeFilter === "today") {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (timeFilter === "7d") return Date.now() - 7 * 24 * 60 * 60 * 1000;
    if (timeFilter === "30d") return Date.now() - 30 * 24 * 60 * 60 * 1000;
    return null;
  })();

  const filteredGenerations = useMemo(() => generations.filter((g) => {
    const q = search.trim().toLowerCase();
    const created = Date.parse(g.created_at);
    return (
      (!q || g.prompt_preview.toLowerCase().includes(q)) &&
      (timeCutoff === null || (Number.isFinite(created) && created >= timeCutoff))
    );
  }), [generations, search, timeCutoff]);

  const creativeGenerations = filteredGenerations.filter((g) => generationBucket(g) === "creative");
  const creativeImageGenerations = creativeGenerations.filter((g) => g.media_type === "image");
  const creativeVideoGenerations = creativeGenerations.filter((g) => g.media_type === "video");
  const digitalHumanGenerations = filteredGenerations.filter((g) => generationBucket(g) === "digitalHuman");
  const clipGenerations = filteredGenerations.filter((g) => generationBucket(g) === "clip");
  const aiToolGenerations = filteredGenerations.filter((g) => generationBucket(g) === "aiTool");
  const visibleGenerations = (
    tab === "creative"
      ? (creativeFilter === "image" ? creativeImageGenerations : creativeVideoGenerations)
      :
    tab === "digitalHuman" ? digitalHumanGenerations :
    tab === "clip" ? clipGenerations :
    aiToolFilter === "all"
      ? aiToolGenerations
      : aiToolGenerations.filter((g) => aiToolFilterOf(g) === aiToolFilter)
  );

  const filterActive = timeFilter !== "all";
  const activeOption = timeOptions.find((o) => o.value === timeFilter)!;

  const renderGenerationCard = (g: Generation) => {
    const isVideo = g.media_type === "video";
    const mediaUrl = isVideo ? g.video_url : g.images[0];
    const created = Date.parse(g.created_at);
    return (
      <div
        key={g.id}
        style={{
          minHeight: 260,
          borderRadius: 14,
          overflow: "hidden",
          background: "var(--et-surface)",
          border: "1px solid var(--et-border)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ height: 178, background: "var(--et-surface-2)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {isVideo && mediaUrl ? (
            <video src={mediaUrl} muted playsInline controls style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : mediaUrl ? (
            <img src={mediaUrl} alt={g.prompt_preview} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <span style={{ color: "var(--et-text-subtle)", fontSize: 12 }}>{t("暂无预览", "No preview")}</span>
          )}
        </div>
        <div style={{ padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: "var(--et-text)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {g.prompt_preview || (isVideo ? t("生成视频", "Generated video") : t("生成图片", "Generated image"))}
            </div>
            <div style={{ fontSize: 10, color: "var(--et-text-subtle)", marginTop: 4 }}>
              {Number.isFinite(created) ? relativeTime(created) : ""}
            </div>
          </div>
          {mediaUrl && (
            <a
              href={mediaUrl}
              download
              onClick={(e) => e.stopPropagation()}
              style={{
                flexShrink: 0,
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid var(--et-border)",
                color: "var(--et-text-muted)",
                textDecoration: "none",
                fontSize: 12,
              }}
            >
              {t("下载", "Download")}
            </a>
          )}
        </div>
      </div>
    );
  };

  const emptyState = (msg: string, showImageAction = false) => (
    <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 }}>
      <span style={{ fontSize: 64, fontWeight: "900", color: "var(--et-text-subtle)", fontStyle: "italic", letterSpacing: -2 }}>AIVO</span>
      <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>{msg}</span>
      {showImageAction ? (
        <Link
          href="/agent/create"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            minWidth: 132,
            marginTop: 6,
            padding: "10px 20px",
            borderRadius: 999,
            background: "var(--et-accent)",
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
            textDecoration: "none",
            boxShadow: "0 10px 24px var(--et-accent-glow)",
          }}
        >
          {t("图片创作", "Create Image")}
        </Link>
      ) : null}
    </div>
  );

  const gridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 } as const;

  // Light mode: keep the root transparent so AgentMain's flowing light ambience
  // (video + CSS glow) shows through — same pattern as /agent/create. Dark mode
  // keeps its opaque themed base untouched.
  return (
    <div style={{ minHeight: "100vh", background: mode === "light" ? "transparent" : tokens.bg, padding: isMobile ? "20px 16px 80px" : "32px 32px 48px" }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: "700", color: tokens.text }}>{t("我的资产", "My Assets")}</h1>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, background: tokens.card, borderRadius: 999, padding: 4, width: "fit-content" }}>
        {[
          { key: "creative", label: t("创意", "Creative") },
          { key: "aiTool", label: t("AI工具", "AI Tools") },
          { key: "digitalHuman", label: t("数字人", "Digital Human") },
          { key: "clip", label: t("视频剪辑", "Video Editing") },
        ].map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key as AssetTab)}
            style={{
              padding: isMobile ? "12px 20px" : "7px 20px",
              borderRadius: 999,
              border: "none",
              background: tab === tb.key ? tokens.border : "transparent",
              color: tab === tb.key ? tokens.text : tokens.textAlpha(0.45),
              fontWeight: tab === tb.key ? "600" : "400",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === "creative" ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
          {[
            { key: "image", label: t("图片创作", "Image Creation") },
            { key: "video", label: t("视频创作", "Video Creation") },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setCreativeFilter(item.key as CreativeFilter)}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                border: `1px solid ${creativeFilter === item.key ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`,
                background: creativeFilter === item.key ? "var(--et-accent-soft)" : tokens.card,
                color: creativeFilter === item.key ? tokens.accentSoft : tokens.textAlpha(0.58),
                fontSize: 12,
                fontWeight: creativeFilter === item.key ? "700" : "500",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === "aiTool" ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
          {[
            { key: "all", label: t("全部", "All") },
            { key: "viralImage", label: t("爆款图片复刻", "Viral Image Remake") },
            { key: "viralVideo", label: t("爆款视频复刻", "Viral Video Remake") },
            { key: "poster", label: t("海报生成", "Poster") },
            { key: "logo", label: t("Logo制作", "Logo") },
            { key: "translate", label: t("产品图翻译", "Translate") },
            { key: "cutout", label: t("AI抠图", "Cutout") },
            { key: "upscale", label: t("无损放大", "Upscale") },
            { key: "enhance", label: t("AI超清", "Enhance") },
            { key: "scene", label: t("场景替换", "Scene") },
            { key: "recolor", label: t("商品换色", "Recolor") },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setAiToolFilter(item.key as AiToolFilter)}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                border: `1px solid ${aiToolFilter === item.key ? "var(--et-accent)" : tokens.borderAlpha(0.08)}`,
                background: aiToolFilter === item.key ? "var(--et-accent-soft)" : tokens.card,
                color: aiToolFilter === item.key ? tokens.accentSoft : tokens.textAlpha(0.58),
                fontSize: 12,
                fontWeight: aiToolFilter === item.key ? "700" : "500",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* Filters */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: isMobile ? "1 1 100%" : undefined, minWidth: 0 }}>
          <svg width="14" height="14" fill="none" stroke={tokens.textAlpha(0.3)} strokeWidth="2" viewBox="0 0 24 24" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}>
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder={t("请输入名称", "Search by name")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: isMobile ? "100%" : 280,
              boxSizing: "border-box",
              padding: isMobile ? "12px 12px 12px 32px" : "8px 12px 8px 32px",
              background: tokens.card,
              border: `1px solid ${tokens.borderAlpha(0.08)}`,
              borderRadius: 999,
              color: tokens.text,
              fontSize: 13,
              outline: "none",
            }}
          />
        </div>
        <div style={{ position: "relative", zIndex: filterOpen ? 310 : 1 }}>
          <button
            onClick={(e) => { e.stopPropagation(); setFilterOpen((o) => !o); }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              background: filterActive ? "var(--et-accent-soft)" : tokens.card,
              border: filterActive ? "1px solid var(--et-accent)" : `1px solid ${tokens.borderAlpha(0.08)}`,
              borderRadius: 999,
              color: filterActive ? tokens.accentSoft : tokens.textAlpha(0.6),
              fontSize: 13,
              cursor: "pointer",
              transition: "all 0.12s ease",
            }}
          >
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            {filterActive && (
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--et-accent)", flexShrink: 0 }} />
            )}
            {filterActive ? t(activeOption.zh, activeOption.en) : t("时间筛选", "Time filter")}
            <svg width="8" height="8" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" style={{ transform: filterOpen ? "rotate(180deg)" : "none", transition: "transform 0.14s ease" }}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          {filterOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                top: "calc(100% + 7px)",
                left: 0,
                minWidth: 168,
                background: tokens.cardAlt,
                border: `1px solid ${tokens.borderAlpha(0.1)}`,
                borderRadius: 10,
                boxShadow: mode === "light"
                  ? "0 12px 32px rgba(26,26,46,0.14), 0 0 0 1px var(--et-accent-glow)"
                  : "0 12px 40px rgba(0,0,0,0.7), 0 0 0 1px var(--et-accent-glow)",
                zIndex: 310,
                overflow: "hidden",
              }}
            >
              {timeOptions.map((opt, i) => {
                const active = timeFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => { setTimeFilter(opt.value); setFilterOpen(false); }}
                    onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = tokens.textAlpha(0.04); }}
                    onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      background: active ? "var(--et-accent-soft)" : "transparent",
                      border: "none",
                      borderBottom: i < timeOptions.length - 1 ? `1px solid ${tokens.borderAlpha(0.04)}` : "none",
                      color: active ? tokens.accentSoft : tokens.textAlpha(0.72),
                      fontSize: 12,
                      cursor: "pointer",
                      textAlign: "left",
                      fontFamily: "'Noto Sans SC', sans-serif",
                    }}
                  >
                    {t(opt.zh, opt.en)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <span style={{ marginLeft: "auto", fontSize: 12, color: tokens.textAlpha(0.3) }}>
          {`${visibleGenerations.length} ${t("条", "items")}`}
        </span>
      </div>

      {/* Content */}
      {visibleGenerations.length === 0 ? (
        emptyState(
          tab === "creative"
            ? creativeFilter === "image"
              ? t("暂无图片创作内容。", "No image creations yet.")
              : t("暂无视频创作内容。", "No video creations yet.")
            : tab === "aiTool"
            ? t("暂无 AI 工具生成内容。", "No AI tool outputs yet.")
            : tab === "digitalHuman"
            ? t("暂无数字人内容。", "No digital human outputs yet.")
            : t("暂无视频剪辑内容。", "No video editing outputs yet."),
          tab === "creative" && creativeFilter === "image"
        )
      ) : (
        <div style={gridStyle}>{visibleGenerations.map(renderGenerationCard)}</div>
      )}
    </div>
  );
}
