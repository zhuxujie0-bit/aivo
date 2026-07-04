"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { listProjectsLocal, fetchProjects, removeProjectRemote, newProjectId, pushFavorite, fetchProject, type ProjectMeta } from "@/lib/projects";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import type { Generation } from "@/lib/generations";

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
  const [tab, setTab] = useState<"projects" | "favorites" | "generations">("projects");
  const [favTab, setFavTab] = useState<"project" | "case">("project");
  const [search, setSearch] = useState("");

  // 我的项目 — real projects (localStorage)
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [generations, setGenerations] = useState<Generation[]>([]);
  // Layered load: paint the cached (per-browser) list instantly, then sync the
  // authoritative per-account list down from the server and overwrite.
  const refresh = useCallback(() => {
    setProjects(listProjectsLocal());
    fetchProjects().then(setProjects).catch(() => {});
    fetch("/api/generations")
      .then((res) => (res.ok ? res.json() : { generations: [] }))
      .then((data) => setGenerations(Array.isArray(data.generations) ? data.generations : []))
      .catch(() => {});
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  // 下载全部 — gather every asset url in the project's chat (generated images,
  // videos, 详情图 sections) and POST them to /api/export (mode:"items"), which
  // returns a zip. Images convert to jpg@90; videos pass through untouched.
  const downloadAllAssets = useCallback(async (p: ProjectMeta) => {
    setMenuId(null);
    if (downloadingId) return; // one at a time
    const data = await fetchProject(p.id); // server source of truth, falls back to local

    const msgs = (data?.messages ?? []) as Array<Record<string, unknown>>;
    const layers: { url: string; kind: "image" | "video" }[] = [];
    const seen = new Set<string>();
    const add = (url: unknown, kind: "image" | "video") => {
      if (typeof url === "string" && url && !seen.has(url)) { seen.add(url); layers.push({ url, kind }); }
    };
    for (const m of msgs) {
      if (m?.type === "result" && Array.isArray(m.images)) m.images.forEach((u) => add(u, "image"));
      else if (m?.type === "video") add(m.videoUrl, "video");
      else if (m?.type === "detail-sections" && Array.isArray(m.sections)) {
        (m.sections as Array<{ url?: string }>).forEach((s) => add(s?.url, "image"));
      }
    }
    if (layers.length === 0) { showToast(t("该项目暂无可下载素材", "No downloadable assets in this project")); return; }
    if (layers.length > 40) { showToast(t("素材过多（最多 40 个），请在画布中分批导出", "Too many assets (max 40) — export in batches from the canvas")); return; }

    setDownloadingId(p.id);
    showToast(t("正在打包下载...", "Packaging download..."));
    try {
      const res = await fetch("/api/export", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "items", layers, format: "jpg", quality: 90 }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || "export failed"); }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(p.title || "项目").replace(/[\\/:*?"<>|]/g, "_")}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(t("下载失败: ", "Download failed: ") + String(err).slice(0, 40));
    } finally {
      setDownloadingId(null);
    }
  }, [downloadingId, showToast, t]);

  // 收藏 — 现在以项目的 `favorite` 字段为准（来自 API，跨设备同步）。乐观本地翻转
  // 后 pushFavorite 同步到服务端;失败 best-effort 回退本地标记。
  const toggleFav = useCallback((id: string) => {
    // 必须在 setProjects 之外算出 next：React 不保证同步执行 updater，
    // 若在 updater 里赋值再于下一行读取，next 仍是旧值 → pushFavorite 写错（之前 bug：
    // 永远以 false 持久化，刷新后收藏全没）。
    const next = !projects.find((p) => p.id === id)?.favorite;
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, favorite: next } : p)));
    pushFavorite(id, next).catch(() => {});
  }, [projects]);

  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);

  const openProject = (id: string) => router.push(`/agent/inspiration?project=${id}`);
  const createProject = () => router.push(`/agent/inspiration?project=${newProjectId()}`);
  const removeProject = (id: string) => {
    if (!window.confirm("删除该项目？此操作不可撤销。")) return;
    setProjects((prev) => prev.filter((p) => p.id !== id)); // optimistic remove
    removeProjectRemote(id).catch(() => {});
    setMenuId(null);
  };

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

  // 搜索 + 时间筛选都作用在「我的项目」上（修复：旧版时间筛选只筛收藏 generations，不筛项目）。
  const filteredProjects = projects.filter(
    (p) =>
      p.title.toLowerCase().includes(search.trim().toLowerCase()) &&
      (timeCutoff === null || p.updatedAt >= timeCutoff)
  );
  // 我的收藏 → 项目 = 被收藏的项目（favorite 字段,来自 API;同样吃搜索/时间筛选）。
  const favoriteProjects = filteredProjects.filter((p) => p.favorite);
  const filteredGenerations = generations.filter((g) => {
    const q = search.trim().toLowerCase();
    const created = Date.parse(g.created_at);
    return (
      (!q || g.prompt_preview.toLowerCase().includes(q)) &&
      (timeCutoff === null || (Number.isFinite(created) && created >= timeCutoff))
    );
  });

  const filterActive = timeFilter !== "all";
  const activeOption = timeOptions.find((o) => o.value === timeFilter)!;

  // 共用的项目卡片（我的项目 + 我的收藏 都用它）。
  const renderProjectCard = (p: ProjectMeta) => {
    const faved = p.favorite;
    return (
      <div
        key={p.id}
        onClick={() => openProject(p.id)}
        style={{
          position: "relative",
          height: 220,
          borderRadius: 14,
          overflow: "hidden",
          background: "var(--et-surface)",
          border: "1px solid var(--et-border)",
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          transition: "transform 0.18s, box-shadow 0.18s, border-color 0.18s",
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(-3px)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--et-accent)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 14px 36px rgba(0,0,0,0.5)"; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(0)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--et-border)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "none"; }}
      >
        {/* Cover */}
        <div style={{ flex: 1, background: "var(--et-surface-2)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {p.thumbnail ? (
            <img src={p.thumbnail} alt={p.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <svg width="38" height="38" fill="none" stroke="rgba(244,244,245,0.42)" strokeWidth="1.4" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>
          )}
        </div>
        {/* Meta */}
        <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: "var(--et-text)", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.title}</div>
            <div style={{ fontSize: 10, color: "var(--et-text-subtle)", marginTop: 3 }}>{relativeTime(p.updatedAt)}</div>
          </div>
          {/* ★ 收藏 — 放在三个点旁边 */}
          <button
            onClick={(e) => { e.stopPropagation(); toggleFav(p.id); }}
            title={faved ? t("取消收藏", "Unfavorite") : t("收藏", "Favorite")}
            style={{ width: 26, height: 26, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 6, cursor: "pointer" }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill={faved ? "var(--et-accent)" : "none"} stroke={faved ? "var(--et-accent)" : "var(--et-text-muted)"} strokeWidth="1.6" strokeLinejoin="round">
              <path d="M12 2.6l2.7 5.6 6.1.5-4.6 4 1.4 6L12 15.6 6 18.7l1.4-6-4.6-4 6.1-.5z" />
            </svg>
          </button>
          {/* ⋮ menu */}
          <div style={{ position: "relative", flexShrink: 0 }}>
            <button
              onClick={(e) => { e.stopPropagation(); setMenuId(menuId === p.id ? null : p.id); }}
              style={{ width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 6, color: "var(--et-text-muted)", cursor: "pointer" }}
            >
              <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></svg>
            </button>
            {menuId === p.id && (
              <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", bottom: 30, right: 0, width: 120, zIndex: 10, background: "var(--et-surface-2)", border: "1px solid var(--et-border)", borderRadius: 9, boxShadow: "0 10px 30px rgba(0,0,0,0.55)", padding: 4 }}>
                <button onClick={() => openProject(p.id)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", background: "transparent", border: "none", borderRadius: 6, color: "var(--et-text-muted)", fontSize: 12, cursor: "pointer", textAlign: "left" }}>打开</button>
                <button onClick={() => { toggleFav(p.id); setMenuId(null); }} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", background: "transparent", border: "none", borderRadius: 6, color: "var(--et-text-muted)", fontSize: 12, cursor: "pointer", textAlign: "left" }}>{faved ? "取消收藏" : "收藏"}</button>
                <button onClick={() => downloadAllAssets(p)} disabled={downloadingId === p.id} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", background: "transparent", border: "none", borderRadius: 6, color: downloadingId === p.id ? "var(--et-text-subtle)" : "var(--et-text-muted)", fontSize: 12, cursor: downloadingId === p.id ? "default" : "pointer", textAlign: "left" }}>{downloadingId === p.id ? t("下载中…", "Downloading…") : t("下载全部", "Download all")}</button>
                <button onClick={() => removeProject(p.id)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", background: "transparent", border: "none", borderRadius: 6, color: "#ff6b6b", fontSize: 12, cursor: "pointer", textAlign: "left" }}>删除</button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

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

  const emptyState = (msg: string) => (
    <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 }}>
      <span style={{ fontSize: 64, fontWeight: "900", color: "var(--et-text-subtle)", fontStyle: "italic", letterSpacing: -2 }}>AIVO</span>
      <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>{msg}</span>
    </div>
  );

  const gridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 } as const;

  // Light mode: keep the root transparent so AgentMain's flowing light ambience
  // (video + CSS glow) shows through — same pattern as /agent/create. Dark mode
  // keeps its opaque themed base untouched.
  return (
    <div style={{ minHeight: "100vh", background: mode === "light" ? "transparent" : tokens.bg, padding: isMobile ? "20px 16px 80px" : "32px 32px 48px" }}
      onClick={() => setMenuId(null)}>

      {/* Toast */}
      {toast && (
        <div style={{
          position: "fixed", top: 20, left: "50%", transform: "translateX(-50%)",
          background: "var(--et-surface-2)", border: "1px solid var(--et-border)",
          color: "var(--et-text-muted)", padding: "8px 18px", borderRadius: 999,
          fontSize: 12, zIndex: 500, fontFamily: "'Noto Sans SC', sans-serif",
          pointerEvents: "none", whiteSpace: "nowrap", boxShadow: "0 8px 30px rgba(0,0,0,0.45)",
        }}>{toast}</div>
      )}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: "700", color: tokens.text }}>{t("我的资产", "My Assets")}</h1>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, background: tokens.card, borderRadius: 999, padding: 4, width: "fit-content" }}>
        {[
          { key: "projects", label: t("我的项目", "My Projects") },
          { key: "generations", label: t("生成资产", "Generated") },
          { key: "favorites", label: t("我的收藏", "My Favorites") },
        ].map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key as "projects" | "favorites" | "generations")}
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
          {tab === "projects"
            ? `${filteredProjects.length} ${t("条", "items")}`
            : tab === "generations"
            ? `${filteredGenerations.length} ${t("条", "items")}`
            : favTab === "project"
            ? `${favoriteProjects.length} ${t("条", "items")}`
            : `0 ${t("条", "items")}`}
        </span>
      </div>

      {/* Content */}
      {tab === "projects" ? (
        <div style={gridStyle}>
          {/* New Project Card */}
          <div
            onClick={createProject}
            style={{
              height: 220,
              borderRadius: 14,
              background: "var(--et-surface)",
              border: "1px dashed var(--et-border-strong)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              gap: 10,
              transition: "border-color 0.2s, background 0.2s",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = "var(--et-accent)"; (e.currentTarget as HTMLDivElement).style.background = "var(--et-accent-soft)"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = "var(--et-border-strong)"; (e.currentTarget as HTMLDivElement).style.background = "var(--et-surface)"; }}
          >
            <div style={{ width: 46, height: 46, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="20" height="20" fill="none" stroke="#6366f1" strokeWidth="2.5" viewBox="0 0 24 24">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </div>
            <span style={{ fontSize: 14, color: "var(--et-text-muted)" }}>新建项目</span>
          </div>

          {filteredProjects.map(renderProjectCard)}

          {projects.length === 0 && emptyState("暂无项目，点击「新建项目」开始创作~")}
        </div>
      ) : tab === "generations" ? (
        filteredGenerations.length === 0 ? (
          emptyState(t("暂无生成资产，完成一次图片或视频生成后会出现在这里。", "No generated assets yet. Finished images and videos will appear here."))
        ) : (
          <div style={gridStyle}>{filteredGenerations.map(renderGenerationCard)}</div>
        )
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
                  borderBottom: `2px solid ${favTab === tb.key ? "var(--et-accent)" : "transparent"}`,
                }}
              >
                {tb.label}
              </button>
            ))}
          </div>

          {favTab === "project" ? (
            favoriteProjects.length === 0 ? (
              emptyState(t("暂无收藏~ 在项目卡片点 ★ 收藏", "No favorites yet — tap ★ on a project card"))
            ) : (
              <div style={gridStyle}>{favoriteProjects.map(renderProjectCard)}</div>
            )
          ) : (
            emptyState("暂无内容~")
          )}
        </div>
      )}
    </div>
  );
}
