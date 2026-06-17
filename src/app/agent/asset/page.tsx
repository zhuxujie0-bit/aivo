"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { listProjects, deleteProject, newProjectId, type ProjectMeta } from "@/lib/projects";
import type { Generation } from "@/lib/generations";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

// 读取生成历史 → GET /api/generations（服务端读 PG）。
// 旧版直接 import 服务端 loadGenerations（anon-key Supabase，可跑在浏览器）；迁到
// node-postgres 后数据层仅服务端可用，故客户端改走这个 fetch。出错时返回 []（与旧
// 数据层的优雅降级一致），调用点的 .then((data)=>...) 无需改动。
async function loadGenerations(): Promise<Generation[]> {
  try {
    const res = await fetch("/api/generations");
    if (!res.ok) return [];
    const json = (await res.json()) as { generations?: Generation[] };
    return json.generations ?? [];
  } catch {
    return [];
  }
}

type TimeFilter = "all" | "today" | "7d" | "30d";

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

export default function AssetPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<"projects" | "favorites">("projects");
  const [favTab, setFavTab] = useState<"project" | "case">("project");
  const [search, setSearch] = useState("");

  // 我的项目 — real projects (localStorage)
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [menuId, setMenuId] = useState<string | null>(null);
  const refresh = useCallback(() => setProjects(listProjects()), []);
  useEffect(() => { refresh(); }, [refresh]);

  const openProject = (id: string) => router.push(`/agent/inspiration?project=${id}`);
  const createProject = () => router.push(`/agent/inspiration?project=${newProjectId()}`);
  const removeProject = (id: string) => {
    if (!window.confirm("删除该项目？此操作不可撤销。")) return;
    deleteProject(id);
    setMenuId(null);
    refresh();
  };

  // 我的收藏 → 项目 — saved generations (Supabase)
  const [favProjects, setFavProjects] = useState<Generation[]>([]);
  const [loadingFav, setLoadingFav] = useState(false);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    if (tab === "favorites" && favTab === "project") {
      setLoadingFav(true);
      loadGenerations().then((data) => {
        setFavProjects(data);
        setLoadingFav(false);
      });
    }
  }, [tab, favTab]);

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

  const filtered = favProjects.filter(
    (g) =>
      (search ? g.prompt_preview.includes(search) : true) &&
      (timeCutoff === null || new Date(g.created_at).getTime() >= timeCutoff)
  );
  const filteredProjects = projects.filter((p) => p.title.toLowerCase().includes(search.trim().toLowerCase()));

  const filterActive = timeFilter !== "all";
  const activeOption = timeOptions.find((o) => o.value === timeFilter)!;

  return (
    <div style={{ minHeight: "100vh", background: tokens.bg, padding: isMobile ? "20px 16px 80px" : "32px 32px 48px" }}
      onClick={() => setMenuId(null)}>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: "700", color: tokens.text }}>{t("我的资产", "My Assets")}</h1>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, background: tokens.card, borderRadius: 999, padding: 4, width: "fit-content" }}>
        {[{ key: "projects", label: t("我的项目", "My Projects") }, { key: "favorites", label: t("我的收藏", "My Favorites") }].map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key as "projects" | "favorites")}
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

      {/* Filters */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: isMobile ? "1 1 100%" : undefined, minWidth: 0 }}>
          <svg
            width="14"
            height="14"
            fill="none"
            stroke={tokens.textAlpha(0.3)}
            strokeWidth="2"
            viewBox="0 0 24 24"
            style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
          >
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
              background: filterActive ? (mode === "light" ? "rgba(107,78,255,0.10)" : "rgba(107,78,255,0.14)") : tokens.card,
              border: filterActive
                ? "1px solid rgba(107,78,255,0.55)"
                : `1px solid ${tokens.borderAlpha(0.08)}`,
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
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#9B6BFF", flexShrink: 0 }} />
            )}
            {filterActive ? t(activeOption.zh, activeOption.en) : t("时间筛选", "Time filter")}
            <svg
              width="8"
              height="8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              viewBox="0 0 24 24"
              style={{ transform: filterOpen ? "rotate(180deg)" : "none", transition: "transform 0.14s ease" }}
            >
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
                  ? "0 12px 32px rgba(26,26,46,0.14), 0 0 0 1px rgba(107,78,255,0.08)"
                  : "0 12px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(107,78,255,0.1)",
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
                    onMouseEnter={(e) => {
                      if (!active) (e.currentTarget as HTMLButtonElement).style.background = tokens.textAlpha(0.04);
                    }}
                    onMouseLeave={(e) => {
                      if (!active) (e.currentTarget as HTMLButtonElement).style.background = "transparent";
                    }}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      background: active ? (mode === "light" ? "rgba(107,78,255,0.10)" : "rgba(107,78,255,0.14)") : "transparent",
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
          {tab === "projects"
            ? `${filteredProjects.length} ${t("条", "items")}`
            : tab === "favorites" && favTab === "project"
            ? `${filtered.length} ${t("条", "items")}`
            : `0 ${t("条", "items")}`}
        </span>
      </div>

      {/* Content */}
      {tab === "projects" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            gap: 16,
          }}
        >
          {/* New Project Card */}
          <div
            onClick={createProject}
            style={{
              height: 220,
              borderRadius: 14,
              background: "#1a1a2e",
              border: "1px dashed rgba(255,255,255,0.15)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              gap: 10,
              transition: "border-color 0.2s, background 0.2s",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(107,78,255,0.5)"; (e.currentTarget as HTMLDivElement).style.background = "rgba(107,78,255,0.06)"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(255,255,255,0.15)"; (e.currentTarget as HTMLDivElement).style.background = "#1a1a2e"; }}
          >
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: "50%",
                background: "rgba(107,78,255,0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="20" height="20" fill="none" stroke="#9B6BFF" strokeWidth="2.5" viewBox="0 0 24 24">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </div>
            <span style={{ fontSize: 14, color: "rgba(255,255,255,0.5)" }}>新建项目</span>
          </div>

          {/* Project cards */}
          {filteredProjects.map((p) => (
            <div
              key={p.id}
              onClick={() => openProject(p.id)}
              style={{
                position: "relative",
                height: 220,
                borderRadius: 14,
                overflow: "hidden",
                background: "#1a1a2e",
                border: "1px solid rgba(255,255,255,0.07)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                transition: "transform 0.18s, box-shadow 0.18s, border-color 0.18s",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(-3px)"; (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(107,78,255,0.4)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 14px 36px rgba(0,0,0,0.5)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(0)"; (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(255,255,255,0.07)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "none"; }}
            >
              {/* Cover */}
              <div style={{ flex: 1, background: "rgba(255,255,255,0.03)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                {p.thumbnail ? (
                  <img src={p.thumbnail} alt={p.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <svg width="38" height="38" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.4" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>
                )}
              </div>
              {/* Meta */}
              <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: "#fff", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.title}</div>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 3 }}>{relativeTime(p.updatedAt)}</div>
                </div>
                {/* ⋮ menu */}
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <button
                    onClick={(e) => { e.stopPropagation(); setMenuId(menuId === p.id ? null : p.id); }}
                    style={{ width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 6, color: "rgba(255,255,255,0.5)", cursor: "pointer" }}
                  >
                    <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></svg>
                  </button>
                  {menuId === p.id && (
                    <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", bottom: 30, right: 0, width: 120, zIndex: 10, background: "rgba(20,20,32,0.98)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 9, boxShadow: "0 10px 30px rgba(0,0,0,0.55)", padding: 4 }}>
                      <button onClick={() => openProject(p.id)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", background: "transparent", border: "none", borderRadius: 6, color: "rgba(255,255,255,0.8)", fontSize: 12, cursor: "pointer", textAlign: "left" }}>打开</button>
                      <button onClick={() => removeProject(p.id)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", background: "transparent", border: "none", borderRadius: 6, color: "#ff6b6b", fontSize: 12, cursor: "pointer", textAlign: "left" }}>删除</button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* Empty hint when no projects (full-width row) */}
          {projects.length === 0 && (
            <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 12 }}>
              <span style={{ fontSize: 64, fontWeight: "900", color: "rgba(255,255,255,0.04)", fontStyle: "italic", letterSpacing: -2 }}>ENGINTEL</span>
              <span style={{ fontSize: 14, color: "rgba(255,255,255,0.2)" }}>暂无项目，点击「新建项目」开始创作~</span>
            </div>
          )}
        </div>
      ) : (
        <div>
          {/* Sub-tabs */}
          <div style={{ display: "flex", gap: 16, marginBottom: 24, borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, paddingBottom: 12 }}>
            {[{ key: "project", label: t("项目", "Projects") }, { key: "case", label: t("案例", "Cases") }].map((tb) => (
              <button
                key={tb.key}
                onClick={() => setFavTab(tb.key as "project" | "case")}
                style={{
                  background: "none",
                  border: "none",
                  color: favTab === tb.key ? tokens.text : tokens.textAlpha(0.4),
                  fontWeight: favTab === tb.key ? "700" : "400",
                  fontSize: 14,
                  cursor: "pointer",
                  paddingBottom: 8,
                  borderBottom: `2px solid ${favTab === tb.key ? "#6B4EFF" : "transparent"}`,
                }}
              >
                {tb.label}
              </button>
            ))}
          </div>

          {/* 项目 sub-tab — shows saved generations from Supabase */}
          {favTab === "project" ? (
            loadingFav ? (
              <div style={{ textAlign: "center", paddingTop: 80, color: tokens.textAlpha(0.3), fontSize: 14 }}>{t("加载中…", "Loading…")}</div>
            ) : filtered.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 100, gap: 12 }}>
                <span style={{ fontSize: 64, fontWeight: "900", color: tokens.textAlpha(0.04), fontStyle: "italic", letterSpacing: -2 }}>ENGINTEL</span>
                <span style={{ fontSize: 14, color: tokens.textAlpha(0.2) }}>{t("暂无内容~", "No content yet~")}</span>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
                {filtered.map((gen) => (
                  <div
                    key={gen.id}
                    style={{ borderRadius: 10, overflow: "hidden", background: tokens.card, position: "relative", cursor: "pointer", border: `1px solid ${tokens.borderAlpha(0.06)}` }}
                    onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "rgba(107,78,255,0.35)")}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = tokens.borderAlpha(0.06))}
                  >
                    {gen.media_type === "video" ? (
                      <video
                        src={gen.video_url!}
                        style={{ width: "100%", height: 160, objectFit: "cover", display: "block" }}
                        muted
                        playsInline
                        onMouseEnter={(e) => (e.currentTarget as HTMLVideoElement).play()}
                        onMouseLeave={(e) => (e.currentTarget as HTMLVideoElement).pause()}
                      />
                    ) : (
                      <img
                        src={gen.thumbnail_url}
                        alt={gen.prompt_preview}
                        style={{ width: "100%", height: 160, objectFit: "cover", display: "block" }}
                      />
                    )}
                    <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: "20px 12px 10px", background: "linear-gradient(transparent, rgba(0,0,0,0.8))" }}>
                      <p style={{ fontSize: 12, fontWeight: 600, color: "#fff", marginBottom: 2, lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{gen.prompt_preview}</p>
                      <p style={{ fontSize: 10, color: "rgba(255,255,255,0.45)" }}>{gen.context}</p>
                    </div>
                    {gen.media_type === "video" && (
                      <div style={{ position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,0.6)", borderRadius: 4, padding: "2px 6px", fontSize: 10, color: "#fff" }}>{t("视频", "Video")}</div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : (
            /* 案例 sub-tab — empty for now */
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 100, gap: 12 }}>
              <span style={{ fontSize: 64, fontWeight: "900", color: tokens.textAlpha(0.04), fontStyle: "italic", letterSpacing: -2 }}>ENGINTEL</span>
              <span style={{ fontSize: 14, color: tokens.textAlpha(0.2) }}>{t("暂无内容~", "No content yet~")}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
