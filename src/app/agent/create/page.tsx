"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import QueuePanel from "@/components/QueuePanel";
import CreateHero from "@/components/create/CreateHero";
import CreateComposer from "@/components/create/CreateComposer";
import AIToolGallery from "@/components/create/AIToolGallery";
import MasonryShowcase from "@/components/create/MasonryShowcase";

// Flyelep「创意」landing replica. Compose here → 生成 jumps to the workspace
// (/agent/inspiration), carrying the prompt + params via sessionStorage.
export default function CreatePage() {
  const router = useRouter();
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
    <div style={{ position: "relative", height: "100dvh", overflow: "hidden", background: "#0d0d1a" }}>
      {/* top-right global actions */}
      <div style={{ position: "absolute", top: 18, right: 24, display: "flex", gap: 10, zIndex: 60 }}>
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setShowQueue((v) => !v)}
            style={{ height: 36, padding: "0 14px", display: "flex", alignItems: "center", gap: 6, background: showQueue ? "rgba(107,78,255,0.2)" : "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 999, color: showQueue ? "#c4b5ff" : "rgba(255,255,255,0.82)", fontSize: 13, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}
          >
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
            队列任务
          </button>
          {showQueue && <QueuePanel onClose={() => setShowQueue(false)} />}
        </div>
        <Link href="/agent/invite" style={{ textDecoration: "none" }}>
          <button style={{ height: 36, padding: "0 14px", display: "flex", alignItems: "center", gap: 6, background: "linear-gradient(135deg, rgba(107,78,255,0.28), rgba(155,107,255,0.28))", border: "1px solid rgba(107,78,255,0.4)", borderRadius: 999, color: "#fff", fontSize: 13, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM19 8v6M22 11h-6" /></svg>
            邀请好友
            <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, background: "rgba(255,255,255,0.18)", marginLeft: 2 }}>领算力</span>
          </button>
        </Link>
      </div>

      {/* scroll container (mimics el-scrollbar, infinite-feel) */}
      <div style={{ height: "100%", overflowY: "auto", overflowX: "hidden" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 24px 80px" }}>
          <CreateHero mode={mode} onModeChange={setMode} />
          {/* composer sits in a higher stacking context so its dropdown panels
              overlay the AI工具 gallery / masonry below (not get covered) */}
          <div style={{ marginTop: 28, position: "relative", zIndex: 30 }}>
            <CreateComposer mode={mode} onGenerate={handleGenerate} />
          </div>
          <div style={{ marginTop: 56, position: "relative", zIndex: 1 }}>
            <AIToolGallery onToolClick={() => router.push("/agent/aiTool")} />
          </div>
          <div style={{ marginTop: 48, position: "relative", zIndex: 1 }}>
            <MasonryShowcase />
          </div>
        </div>
      </div>
    </div>
  );
}
