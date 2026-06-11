"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { loadGenerations, type Generation } from "@/lib/supabase-generations";

export default function AssetPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"projects" | "favorites">("projects");
  const [favTab, setFavTab] = useState<"project" | "case">("project");
  const [search, setSearch] = useState("");
  const [favProjects, setFavProjects] = useState<Generation[]>([]);
  const [loadingFav, setLoadingFav] = useState(false);

  useEffect(() => {
    if (tab === "favorites" && favTab === "project") {
      setLoadingFav(true);
      loadGenerations().then((data) => {
        setFavProjects(data);
        setLoadingFav(false);
      });
    }
  }, [tab, favTab]);

  const filtered = favProjects.filter((g) =>
    search ? g.prompt_preview.includes(search) : true
  );

  return (
    <div style={{ minHeight: "100vh", background: "#0d0d1a", padding: "32px 32px 48px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: "700", color: "#fff" }}>我的资产</h1>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, background: "#1a1a2e", borderRadius: 999, padding: 4, width: "fit-content" }}>
        {[{ key: "projects", label: "我的项目" }, { key: "favorites", label: "我的收藏" }].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as "projects" | "favorites")}
            style={{
              padding: "7px 20px",
              borderRadius: 999,
              border: "none",
              background: tab === t.key ? "#2a2a4a" : "transparent",
              color: tab === t.key ? "#fff" : "rgba(255,255,255,0.45)",
              fontWeight: tab === t.key ? "600" : "400",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
        <div style={{ position: "relative" }}>
          <svg
            width="14"
            height="14"
            fill="none"
            stroke="rgba(255,255,255,0.3)"
            strokeWidth="2"
            viewBox="0 0 24 24"
            style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder="请输入名称"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: 280,
              padding: "8px 12px 8px 32px",
              background: "#1a1a2e",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 999,
              color: "#fff",
              fontSize: 13,
              outline: "none",
            }}
          />
        </div>
        <button
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            background: "#1a1a2e",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 999,
            color: "rgba(255,255,255,0.6)",
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          时间筛选
        </button>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
          {tab === "favorites" && favTab === "project" ? `${filtered.length} 条` : "0 条"}
        </span>
      </div>

      {/* Content */}
      {tab === "projects" ? (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
            {/* New Project Card */}
            <div
              onClick={() => router.push("/agent/inspiration")}
              style={{
                height: 200,
                borderRadius: 12,
                background: "#1a1a2e",
                border: "1px dashed rgba(255,255,255,0.15)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                gap: 10,
                transition: "border-color 0.2s",
              }}
              onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "rgba(107,78,255,0.5)")}
              onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "rgba(255,255,255,0.15)")}
            >
              <div style={{ width: 44, height: 44, borderRadius: "50%", background: "rgba(107,78,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="20" height="20" fill="none" stroke="#9B6BFF" strokeWidth="2.5" viewBox="0 0 24 24">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </div>
              <span style={{ fontSize: 14, color: "rgba(255,255,255,0.5)" }}>新建项目</span>
            </div>
          </div>

          {/* Empty State */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 }}>
            <span style={{ fontSize: 64, fontWeight: "900", color: "rgba(255,255,255,0.04)", fontStyle: "italic", letterSpacing: -2 }}>ENGINTEL</span>
            <span style={{ fontSize: 14, color: "rgba(255,255,255,0.2)" }}>暂无项目~</span>
          </div>
        </div>
      ) : (
        <div>
          {/* Sub-tabs */}
          <div style={{ display: "flex", gap: 16, marginBottom: 24, borderBottom: "1px solid rgba(255,255,255,0.06)", paddingBottom: 12 }}>
            {[{ key: "project", label: "项目" }, { key: "case", label: "案例" }].map((t) => (
              <button
                key={t.key}
                onClick={() => setFavTab(t.key as "project" | "case")}
                style={{
                  background: "none",
                  border: "none",
                  color: favTab === t.key ? "#fff" : "rgba(255,255,255,0.4)",
                  fontWeight: favTab === t.key ? "700" : "400",
                  fontSize: 14,
                  cursor: "pointer",
                  paddingBottom: 8,
                  borderBottom: `2px solid ${favTab === t.key ? "#6B4EFF" : "transparent"}`,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* 项目 sub-tab — shows saved generations from Supabase */}
          {favTab === "project" ? (
            loadingFav ? (
              <div style={{ textAlign: "center", paddingTop: 80, color: "rgba(255,255,255,0.3)", fontSize: 14 }}>加载中…</div>
            ) : filtered.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 100, gap: 12 }}>
                <span style={{ fontSize: 64, fontWeight: "900", color: "rgba(255,255,255,0.04)", fontStyle: "italic", letterSpacing: -2 }}>ENGINTEL</span>
                <span style={{ fontSize: 14, color: "rgba(255,255,255,0.2)" }}>暂无内容~</span>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
                {filtered.map((gen) => (
                  <div
                    key={gen.id}
                    style={{ borderRadius: 10, overflow: "hidden", background: "#1a1a2e", position: "relative", cursor: "pointer", border: "1px solid rgba(255,255,255,0.06)" }}
                    onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "rgba(107,78,255,0.35)")}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "rgba(255,255,255,0.06)")}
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
                      <p style={{ fontSize: 12, fontWeight: 600, color: "#fff", marginBottom: 2, lineHeight: 1.3 }}>{gen.prompt_preview}…</p>
                      <p style={{ fontSize: 10, color: "rgba(255,255,255,0.45)" }}>{gen.context}</p>
                    </div>
                    {gen.media_type === "video" && (
                      <div style={{ position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,0.6)", borderRadius: 4, padding: "2px 6px", fontSize: 10, color: "#fff" }}>视频</div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : (
            /* 案例 sub-tab — empty for now */
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 100, gap: 12 }}>
              <span style={{ fontSize: 64, fontWeight: "900", color: "rgba(255,255,255,0.04)", fontStyle: "italic", letterSpacing: -2 }}>ENGINTEL</span>
              <span style={{ fontSize: 14, color: "rgba(255,255,255,0.2)" }}>暂无内容~</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
