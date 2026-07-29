"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import QueuePanel from "@/components/QueuePanel";
import CreateHero from "@/components/create/CreateHero";
import CreateComposer from "@/components/create/CreateComposer";
import AIToolGallery from "@/components/create/AIToolGallery";
import MasonryShowcase from "@/components/create/MasonryShowcase";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useI18n } from "@/components/uiPrefs";

const AI_TOOL_ROUTES: Record<string, string> = {
  "hit-image": "/agent/aiTool/viral-image",
  "hit-video": "/agent/aiTool/viral-video",
  "scene-replace": "/agent/aiTool/scene",
  "partial-repaint": "/agent/aiTool/inpaint",
  "product-replace": "/agent/aiTool/product-swap",
  cutout: "/agent/aiTool/cutout",
};

// Flyelep「创意」landing replica. Compose here → 生成 jumps to the workspace
// (/agent/inspiration), carrying the prompt + params via sessionStorage.
export default function CreatePage() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const [mode, setMode] = useState<"image" | "video">("image");
  const [showQueue, setShowQueue] = useState(false);

  const handleGenerate = (payload: Record<string, unknown>) => {
    try {
      sessionStorage.setItem("szyqai_pending_generation", JSON.stringify({ ...payload, mode }));
    } catch {}
    const prompt = typeof payload.prompt === "string" ? payload.prompt : "";
    router.push(`/agent/inspiration?from=create&mode=${mode}&prompt=${encodeURIComponent(prompt)}`);
  };

  return (
    <div style={{ position: "relative", height: "100dvh", overflow: "hidden", background: "transparent" }}>
      {/* top-right global actions — glass pills so they read over any scrolled content.
          Hidden on mobile to keep the generation view to the basics (composer only). */}
      <div style={{ position: "absolute", top: 18, right: 24, display: isMobile ? "none" : "flex", gap: 10, zIndex: 60 }}>
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setShowQueue((v) => !v)}
            onMouseEnter={(e) => { if (!showQueue) e.currentTarget.style.background = "var(--et-surface-3)"; }}
            onMouseLeave={(e) => { if (!showQueue) e.currentTarget.style.background = "var(--et-surface-2)"; }}
            style={{ height: 36, padding: "0 14px", display: "flex", alignItems: "center", gap: 6, background: showQueue ? "var(--et-accent-soft)" : "var(--et-surface-2)", border: showQueue ? "1px solid var(--et-accent)" : "1px solid var(--et-border)", borderRadius: 999, color: showQueue ? "var(--et-accent)" : "var(--et-text-muted)", fontSize: 13, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", boxShadow: "0 4px 18px rgba(0,0,0,0.35)", transition: "background 0.16s" }}
          >
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
            {t("队列任务", "Queue")}
          </button>
          {showQueue && <QueuePanel onClose={() => setShowQueue(false)} />}
        </div>
        <Link href="/agent/invite" style={{ textDecoration: "none" }}>
          <button
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = "0 4px 22px var(--et-accent-glow)"; e.currentTarget.style.background = "var(--et-accent)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "0 4px 18px var(--et-accent-glow)"; e.currentTarget.style.background = "var(--et-accent)"; }}
            style={{ height: 36, padding: "0 14px", display: "flex", alignItems: "center", gap: 6, background: "var(--et-accent)", border: "1px solid var(--et-accent)", borderRadius: 999, color: "#fff", fontSize: 13, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", boxShadow: "0 4px 18px var(--et-accent-glow)", transition: "background 0.16s, box-shadow 0.16s" }}>
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM19 8v6M22 11h-6" /></svg>
            {t("邀请好友", "Invite")}
            <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, background: "rgba(var(--et-ink-rgb),0.22)", marginLeft: 2 }}>{t("领算力", "Earn Credits")}</span>
          </button>
        </Link>
      </div>

      {/* scroll container (mimics el-scrollbar, infinite-feel) */}
      <div style={{ height: "100%", overflowY: "auto", overflowX: "hidden" }}>
        {/* The hero lives directly in the scrolling content area so its promo bar
            can fill the full space beside the sidebar at every viewport width. */}
        <CreateHero
          mode={mode}
          onModeChange={(m) =>
            m === "agent"
              ? router.push("/agent/inspiration?from=create&mode=agent")
              : setMode(m)
          }
        />
        <div style={{ maxWidth: isMobile ? "100%" : 1680, margin: "0 auto", padding: "0 24px 80px" }}>
          {/* composer sits in a higher stacking context so its dropdown panels
              overlay the AI工具 gallery / masonry below (not get covered) */}
          <div style={{ marginTop: 28, position: "relative", zIndex: 30 }}>
            <CreateComposer mode={mode} onGenerate={handleGenerate} />
          </div>
          {/* On mobile keep only the generation basics (hero + composer) — the
              AI-tool gallery and the masonry showcase are desktop-only extras. */}
          {!isMobile && (
            <>
              <div style={{ marginTop: 56, position: "relative", zIndex: 1 }}>
                <AIToolGallery onToolClick={(key) => router.push(AI_TOOL_ROUTES[key] ?? "/agent/aiTool")} />
              </div>
              <div style={{ marginTop: 48, position: "relative", zIndex: 1 }}>
                <MasonryShowcase />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
