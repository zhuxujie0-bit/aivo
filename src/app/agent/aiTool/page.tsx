"use client";

import { useState } from "react";
import Link from "next/link";
import QueuePanel from "@/components/QueuePanel";
import { useIsMobile } from "@/hooks/useIsMobile";

const TOOLS = [
  { label: "AI抠图", sub: "自动识别前景，精准智能抠图", badge: null, image: "/tool-demos/tool-cutout.jpg", grad: "linear-gradient(135deg, #1a0a2a, #3a1a5a)", href: "/agent/aiTool/cutout" },
  { label: "无损放大", sub: "4× 无损放大，保持原图清晰度", badge: null, image: "/tool-demos/tool-upscale.jpg", grad: "linear-gradient(135deg, #0a2a3a, #1a5a7a)", href: "/agent/aiTool/upscale" },
  { label: "AI超清", sub: "智能提升画质，让模糊变清晰", badge: null, image: "/tool-demos/tool-enhance.jpg", grad: "linear-gradient(135deg, #0a1a2a, #1a3a5a)", href: "/agent/aiTool/upscale?mode=enhance" },
  { label: "场景替换", sub: "AI智能替换产品背景场景", badge: null, image: "/tool-demos/tool-scene.jpg", grad: "linear-gradient(135deg, #2a1a00, #5a3a00)", href: "/agent/aiTool/scene" },
  { label: "商品换色", sub: "智能改变产品颜色，保持材质光泽", badge: null, image: "/tool-demos/tool-recolor.jpg", grad: "linear-gradient(135deg, #2a0a2a, #5a1a5a)", href: "/agent/aiTool/recolor" },
];

export default function AIToolPage() {
  const [showQueuePanel, setShowQueuePanel] = useState(false);
  const isMobile = useIsMobile();

  return (
    <div style={{ minHeight: "100dvh", background: "#0d0d1a", padding: isMobile ? "20px 16px 80px" : "32px 32px 48px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: "900", color: "#fff", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#9B6BFF" }}>✦</span> AI 工具箱
          </h1>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.45)" }}>
            轻松实现真实场景中、建站、翻译、切图、配色等操作
          </p>
        </div>
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setShowQueuePanel(!showQueuePanel)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              background: "#1e1e2d",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 999,
              color: "#fff",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            🕐 历史记录
          </button>
          {showQueuePanel && <QueuePanel onClose={() => setShowQueuePanel(false)} />}
        </div>
      </div>

      {/* Section Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 15, fontWeight: "600", color: "#fff" }}>全部工具</span>
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>已上线5个工具</span>
      </div>

      {/* Tool Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)",
          gap: isMobile ? 12 : 16,
        }}
      >
        {TOOLS.map((tool) => (
          <Link key={tool.label} href={tool.href} style={{ textDecoration: "none" }}>
            <div
              style={{
                height: 130,
                borderRadius: 12,
                background: tool.image ? undefined : tool.grad,
                backgroundImage: tool.image
                  ? `linear-gradient(to top right, rgba(13,13,26,0.82) 0%, transparent 58%), url('${tool.image}')`
                  : undefined,
                backgroundSize: "cover",
                backgroundPosition: "center",
                border: "1px solid rgba(255,255,255,0.06)",
                position: "relative",
                cursor: "pointer",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                padding: 14,
                transition: "transform 0.15s, border-color 0.15s",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLDivElement).style.transform = "translateY(-2px)";
                (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(107,78,255,0.4)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLDivElement).style.transform = "translateY(0)";
                (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(255,255,255,0.06)";
              }}
            >
              {tool.badge && (
                <span
                  style={{
                    position: "absolute",
                    top: 10,
                    left: 10,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: tool.badge === "New" ? "#EF4444" : "rgba(0,0,0,0.5)",
                    fontSize: 10,
                    fontWeight: "700",
                    color: "#fff",
                    border: tool.badge !== "New" ? "1px solid rgba(255,255,255,0.2)" : "none",
                  }}
                >
                  {tool.badge}
                </span>
              )}
              {/* Decorative circle */}
              <div
                style={{
                  position: "absolute",
                  top: -20,
                  right: -20,
                  width: 80,
                  height: 80,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,0.05)",
                }}
              />
              <div>
                <p style={{ fontSize: 14, fontWeight: "700", color: "#fff", marginBottom: 3 }}>{tool.label}</p>
                <p style={{ fontSize: 11, color: "rgba(255,255,255,0.55)" }}>{tool.sub}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Floating Help */}
      <button
        style={{
          position: "fixed",
          bottom: 24,
          right: 24,
          width: 40,
          height: 40,
          borderRadius: "50%",
          background: "#1e1e2d",
          border: "1px solid rgba(255,255,255,0.1)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "rgba(255,255,255,0.7)",
          zIndex: 100,
        }}
      >
        <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3" />
          <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" strokeWidth="3" />
        </svg>
      </button>
    </div>
  );
}
