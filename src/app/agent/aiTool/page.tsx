"use client";

import { useState } from "react";
import Link from "next/link";
import QueuePanel from "@/components/QueuePanel";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useI18n, useTheme } from "@/components/uiPrefs";

const TOOLS = [
  { label: "爆款图片复刻", labelEn: "Viral Image Remake", sub: "参考爆款构图与光影，生成你自己的高转化商品图", subEn: "Learn a viral visual formula while preserving your own product", badge: "New", image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg", grad: "linear-gradient(135deg, #431407, #b45309)", href: "/agent/aiTool/viral-image", cardClass: "tool-card-viral-image", effectOverlayClass: null },
  { label: "爆款视频复刻", labelEn: "Viral Video Remake", sub: "上传人物图片与动作视频，一键复刻同款动作", subEn: "Transfer motion from a reference video to your character", badge: "New", image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-video-storyboard.jpg", grad: "linear-gradient(135deg, #111827, #4f46e5)", href: "/agent/aiTool/viral-video", cardClass: "tool-card-viral-video", effectOverlayClass: null },
  { label: "AI抠图", labelEn: "AI Cutout", sub: "自动识别前景，精准智能抠图", subEn: "Auto-detects the subject for precise smart cutout", badge: null, image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-cutout.jpg", grad: "linear-gradient(135deg, #1a0a2a, #3a1a5a)", href: "/agent/aiTool/cutout", cardClass: "tool-card-cutout", effectOverlayClass: null },
  { label: "无损放大", labelEn: "Lossless Upscale", sub: "4× 无损放大，保持原图清晰度", subEn: "4× lossless upscaling, keeps original sharpness", badge: null, image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-upscale.jpg", grad: "linear-gradient(135deg, #0a2a3a, #1a5a7a)", href: "/agent/aiTool/upscale", cardClass: "tool-card-upscale", effectOverlayClass: null },
  { label: "AI超清", labelEn: "AI Enhance", sub: "智能提升画质，让模糊变清晰", subEn: "Smart quality boost that turns blur into clarity", badge: null, image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-enhance.jpg", grad: "linear-gradient(135deg, #0a1a2a, #1a3a5a)", href: "/agent/aiTool/upscale?mode=enhance", cardClass: "tool-card-enhance", effectOverlayClass: "enhance-blur-overlay" },
  { label: "场景替换", labelEn: "Scene Swap", sub: "AI智能替换产品背景场景", subEn: "AI replaces the product background scene", badge: null, image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-scene.jpg", grad: "linear-gradient(135deg, #2a1a00, #5a3a00)", href: "/agent/aiTool/scene", cardClass: "tool-card-scene", effectOverlayClass: "scene-before-overlay" },
  { label: "商品换色", labelEn: "Product Recolor", sub: "智能改变产品颜色，保持材质光泽", subEn: "Change product colors while keeping material sheen", badge: null, image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-recolor.jpg", grad: "linear-gradient(135deg, #2a0a2a, #5a1a5a)", href: "/agent/aiTool/recolor", cardClass: "tool-card-recolor", effectOverlayClass: null },
  { label: "产品图翻译", labelEn: "Product Image Translate", sub: "翻译商品图文字，保留原版式", subEn: "Translate product-image text while preserving layout", badge: "New", image: "https://images.unsplash.com/photo-1607083206869-4c7672e72a8a?auto=format&fit=crop&w=1200&q=80", grad: "linear-gradient(135deg, #12312f, #2563eb)", href: "/agent/aiTool/translate", cardClass: "tool-card-translate", effectOverlayClass: "translate-text-overlay" },
  { label: "海报生成", labelEn: "Poster Design", sub: "输入卖点与风格，快速生成电商宣传海报", subEn: "Turn selling points into polished promo posters", badge: "New", image: "https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1200&q=80", grad: "linear-gradient(135deg, #4b1d1d, #b45309)", href: "/agent/aiTool/poster", cardClass: "tool-card-poster", effectOverlayClass: "poster-grid-overlay" },
  { label: "Logo制作", labelEn: "Logo Maker", sub: "品牌名、行业、风格一键生成多款 Logo", subEn: "Create logo directions from brand, industry and style", badge: "New", image: "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1200&q=80", grad: "linear-gradient(135deg, #172554, #4f46e5)", href: "/agent/aiTool/logo", cardClass: "tool-card-logo", effectOverlayClass: "logo-mark-overlay" },
];

export default function AIToolPage() {
  const [showQueuePanel, setShowQueuePanel] = useState(false);
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const { tokens, mode } = useTheme();

  // Light mode: keep the root transparent so AgentMain's flowing light ambience
  // (video + CSS glow) shows through — same pattern as /agent/create. Dark mode
  // keeps its opaque themed base untouched.
  return (
    <div className="ai-tool-surface" style={{ minHeight: "100dvh", background: mode === "light" ? "transparent" : tokens.bg, padding: isMobile ? "20px 16px 80px" : "32px 32px 48px" }}>
      <style>{`
        /* ─── Scan bar sweep ─── */
        @keyframes scanSweep {
          0%   { top: -4px; opacity: 1; }
          85%  { top: 100%;  opacity: 1; }
          100% { top: 100%;  opacity: 0; }
        }

        .scan-bar {
          position: absolute;
          left: 0;
          width: 100%;
          height: 3px;
          background: rgba(var(--et-accent-rgb), 0.6);
          box-shadow: 0 0 8px 3px rgba(var(--et-accent-rgb), 0.5), 0 0 2px 1px rgba(var(--et-ink-rgb), 0.4);
          pointer-events: none;
          opacity: 0;
          top: -4px;
          border-radius: 2px;
          z-index: 3;
        }

        /* Card wraps — base transition (transform + border-color) */
        .tool-card-viral-image,
        .tool-card-viral-video,
        .tool-card-cutout,
        .tool-card-upscale,
        .tool-card-enhance,
        .tool-card-scene,
        .tool-card-recolor,
        .tool-card-translate,
        .tool-card-poster,
        .tool-card-logo {
          transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
        }

        /* ─── Trigger scan bar on card hover ─── */
        .tool-card-viral-image:hover .scan-bar,
        .tool-card-viral-video:hover .scan-bar,
        .tool-card-cutout:hover .scan-bar,
        .tool-card-upscale:hover .scan-bar,
        .tool-card-enhance:hover .scan-bar,
        .tool-card-scene:hover .scan-bar,
        .tool-card-recolor:hover .scan-bar,
        .tool-card-translate:hover .scan-bar,
        .tool-card-poster:hover .scan-bar,
        .tool-card-logo:hover .scan-bar {
          animation: scanSweep 1.2s linear infinite;
        }

        /* ─── Overlay fade layer (lightens on hover) ─── */
        .card-overlay {
          position: absolute;
          inset: 0;
          background: rgba(13, 13, 26, 0.45);
          pointer-events: none;
          transition: background 0.25s ease;
          z-index: 1;
        }
        .tool-card-viral-image:hover .card-overlay,
        .tool-card-viral-video:hover .card-overlay,
        .tool-card-cutout:hover .card-overlay,
        .tool-card-upscale:hover .card-overlay,
        .tool-card-enhance:hover .card-overlay,
        .tool-card-scene:hover .card-overlay,
        .tool-card-recolor:hover .card-overlay,
        .tool-card-translate:hover .card-overlay,
        .tool-card-poster:hover .card-overlay,
        .tool-card-logo:hover .card-overlay {
          background: rgba(13, 13, 26, 0.22);
        }

        /* ─── Blur-peel: synced to scanSweep (1.2s), peels blur from top down ─── */
        @keyframes blurPeel {
          0%   { clip-path: inset(0% 0 0 0); }
          85%  { clip-path: inset(100% 0 0 0); }
          100% { clip-path: inset(100% 0 0 0); }
        }

        /* AI超清 — blurry version of photo starts full, peels to reveal sharp below */
        .enhance-blur-overlay {
          position: absolute;
          inset: 0;
          background-image: url('https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-enhance.jpg');
          background-size: cover;
          background-position: center;
          filter: blur(7px) brightness(0.6);
          clip-path: inset(100% 0 0 0);
          pointer-events: none;
          z-index: 2;
        }
        .tool-card-enhance:hover .enhance-blur-overlay {
          animation: blurPeel 1.2s linear infinite;
        }

        /* 场景替换 — warm vintage overlay peels to reveal real AI scene */
        .scene-before-overlay {
          position: absolute;
          inset: 0;
          background-image: url('https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/tool-scene.jpg');
          background-size: cover;
          background-position: center;
          filter: sepia(90%) hue-rotate(-20deg) brightness(0.8) saturate(0.7);
          clip-path: inset(100% 0 0 0);
          pointer-events: none;
          z-index: 2;
        }
        .tool-card-scene:hover .scene-before-overlay {
          animation: blurPeel 1.2s linear infinite;
        }

        .poster-grid-overlay {
          position: absolute;
          inset: 0;
          background:
            linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px);
          background-size: 24px 24px;
          opacity: 0;
          pointer-events: none;
          z-index: 2;
          transition: opacity 0.2s ease;
        }
        .tool-card-poster:hover .poster-grid-overlay {
          opacity: 1;
        }

        .logo-mark-overlay {
          position: absolute;
          inset: auto 14px 14px auto;
          width: 46px;
          height: 46px;
          border-radius: 14px;
          border: 1px solid rgba(255,255,255,0.26);
          background: radial-gradient(circle at 30% 30%, rgba(255,255,255,0.4), rgba(255,255,255,0.06));
          backdrop-filter: blur(5px);
          box-shadow: 0 10px 30px rgba(79, 70, 229, 0.22);
          pointer-events: none;
          z-index: 2;
          opacity: 0.8;
        }
        .logo-mark-overlay::before,
        .logo-mark-overlay::after {
          content: "";
          position: absolute;
          inset: 10px;
          border-radius: 10px;
          border: 2px solid rgba(255,255,255,0.65);
        }
        .logo-mark-overlay::after {
          inset: 16px;
          transform: rotate(45deg);
          border-radius: 6px;
        }

        .translate-text-overlay {
          position: absolute;
          top: 12px;
          right: 12px;
          width: 118px;
          height: 52px;
          border-radius: 14px;
          border: 1px solid rgba(255,255,255,0.22);
          background: rgba(15, 23, 42, 0.52);
          backdrop-filter: blur(7px);
          box-shadow: 0 14px 34px rgba(20, 184, 166, 0.18);
          pointer-events: none;
          z-index: 2;
          opacity: 0.88;
          transform: translateY(4px);
          transition: transform 0.18s ease, opacity 0.18s ease;
        }
        .translate-text-overlay::before {
          content: "CN → EN";
          position: absolute;
          left: 12px;
          top: 8px;
          color: rgba(255,255,255,0.88);
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.04em;
        }
        .translate-text-overlay::after {
          content: "泡沫丰富 → Rich foam";
          position: absolute;
          left: 12px;
          right: 12px;
          bottom: 8px;
          color: rgba(255,255,255,0.62);
          font-size: 9px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* ─── Per-card border + glow on hover ─── */

        /* AI抠图 — sharp clean white flash */
        .tool-card-cutout:hover {
          transform: translateY(-2px);
          border-color: rgba(var(--et-ink-rgb), 0.5) !important;
          box-shadow: 0 0 0 1px rgba(var(--et-ink-rgb), 0.15);
        }

        /* 无损放大 — zoom + blue glow */
        .tool-card-upscale:hover {
          transform: scale(1.03) translateY(-2px);
          border-color: rgba(59, 130, 246, 0.5) !important;
          box-shadow: 0 4px 20px rgba(59, 130, 246, 0.2);
        }

        /* AI超清 — cyan clarity glow */
        .tool-card-enhance:hover {
          transform: translateY(-2px);
          border-color: rgba(95, 223, 223, 0.5) !important;
          box-shadow: 0 4px 20px rgba(95, 223, 223, 0.18);
        }

        /* 场景替换 — warm golden glow */
        .tool-card-scene:hover {
          transform: translateY(-2px);
          border-color: rgba(251, 191, 36, 0.4) !important;
          box-shadow: 0 4px 20px rgba(251, 191, 36, 0.15);
        }

        /* 商品换色 — rainbow shimmer border via animated pseudo-element ring */
        @keyframes rainbowRing {
          0%   { border-color: rgba(var(--et-accent-rgb), 0.7); }
          16%  { border-color: rgba(59, 130, 246, 0.7);  }
          33%  { border-color: rgba(95, 223, 223, 0.7);  }
          50%  { border-color: rgba(52, 211, 153, 0.7);  }
          66%  { border-color: rgba(251, 191, 36, 0.7);  }
          83%  { border-color: rgba(239, 68, 68, 0.7);   }
          100% { border-color: rgba(var(--et-accent-rgb), 0.7);  }
        }

        .tool-card-recolor:hover {
          transform: translateY(-2px);
          animation: rainbowRing 2s linear infinite;
          box-shadow: 0 4px 20px rgba(var(--et-accent-rgb), 0.2);
        }

        .tool-card-translate:hover {
          transform: translateY(-2px);
          border-color: rgba(20, 184, 166, 0.55) !important;
          box-shadow: 0 8px 26px rgba(20, 184, 166, 0.20);
        }
        .tool-card-translate:hover .translate-text-overlay {
          opacity: 1;
          transform: translateY(0);
        }

        .tool-card-poster:hover {
          transform: translateY(-2px);
          border-color: rgba(249, 115, 22, 0.48) !important;
          box-shadow: 0 8px 26px rgba(249, 115, 22, 0.18);
        }

        .tool-card-logo:hover {
          transform: translateY(-2px);
          border-color: rgba(99, 102, 241, 0.55) !important;
          box-shadow: 0 8px 26px rgba(99, 102, 241, 0.22);
        }

        .tool-card-viral-image:hover {
          transform: translateY(-2px);
          border-color: rgba(245, 158, 11, 0.62) !important;
          box-shadow: 0 8px 28px rgba(234, 88, 12, 0.22);
        }

        .tool-card-viral-video:hover {
          transform: translateY(-2px);
          border-color: rgba(99, 102, 241, 0.62) !important;
          box-shadow: 0 8px 28px rgba(79, 70, 229, 0.24);
        }

        /* Accessibility: disable animations for users who prefer reduced motion */
        @media (prefers-reduced-motion: reduce) {
          .scan-bar,
          .tool-card-viral-image:hover .scan-bar,
          .tool-card-viral-video:hover .scan-bar,
          .tool-card-cutout:hover .scan-bar,
          .tool-card-upscale:hover .scan-bar,
          .tool-card-enhance:hover .scan-bar,
          .tool-card-scene:hover .scan-bar,
          .tool-card-recolor:hover .scan-bar,
          .tool-card-translate:hover .scan-bar {
            animation: none;
            opacity: 0;
          }
          .tool-card-recolor:hover {
            animation: none;
          }
          .enhance-blur-overlay,
          .scene-before-overlay {
            animation: none;
            clip-path: inset(100% 0 0 0);
          }
          .tool-card-viral-image,
          .tool-card-viral-video,
          .tool-card-cutout,
          .tool-card-upscale,
          .tool-card-enhance,
          .tool-card-scene,
          .tool-card-recolor,
          .tool-card-translate,
          .tool-card-poster,
          .tool-card-logo {
            transition: none;
          }
        }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: "900", color: "var(--et-text)", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "var(--et-accent)" }}>✦</span> {t("AI 工具箱", "AI Toolbox")}
          </h1>
          <p style={{ fontSize: 13, color: mode === "light" ? "var(--et-text-subtle)" : tokens.textAlpha(0.45) }}>
            {t("轻松实现真实场景中、建站、翻译、切图、配色等操作", "Easily handle scene swaps, upscaling, translation, cutouts, recoloring and more")}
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
              background: tokens.card,
              border: `1px solid ${tokens.borderAlpha(0.1)}`,
              borderRadius: 999,
              color: tokens.text,
              fontSize: 13,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            🕐 {t("历史记录", "History")}
          </button>
          {showQueuePanel && <QueuePanel onClose={() => setShowQueuePanel(false)} />}
        </div>
      </div>

      {/* Section Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 15, fontWeight: "600", color: mode === "light" ? "var(--et-text)" : tokens.text }}>{t("全部工具", "All Tools")}</span>
        <span style={{ fontSize: 12, color: mode === "light" ? "var(--et-text-subtle)" : tokens.textAlpha(0.35) }}>{t(`已上线${TOOLS.length}个工具`, `${TOOLS.length} tools live`)}</span>
      </div>

      {/* Tool Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(5, minmax(0, 1fr))",
          gap: isMobile ? 12 : 16,
        }}
      >
        {TOOLS.map((tool) => (
          <Link key={tool.label} href={tool.href} style={{ textDecoration: "none" }}>
            <div
              className={tool.cardClass}
              style={{
                height: 130,
                borderRadius: 12,
                background: tool.image ? undefined : tool.grad,
                backgroundImage: tool.image ? `url('${tool.image}')` : undefined,
                backgroundSize: "cover",
                backgroundPosition: "center",
                border: `1px solid ${tokens.borderAlpha(0.06)}`,
                position: "relative",
                cursor: "pointer",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                padding: 14,
              }}
            >
              {/* Overlay fade — transitions on hover via .card-overlay CSS class */}
              <div className="card-overlay" />
              {/* Scan bar — animated via .scan-bar CSS class on parent hover */}
              <div className="scan-bar" />
              {/* Per-card effect overlay (blur-peel for enhance, scene-swap for scene) */}
              {tool.effectOverlayClass && <div className={tool.effectOverlayClass} />}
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
                    color: "var(--et-text)",
                    border: tool.badge !== "New" ? "1px solid var(--et-border)" : "none",
                    zIndex: 2,
                  } as React.CSSProperties}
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
                  background: "rgba(var(--et-ink-rgb),0.05)",
                  zIndex: 2,
                }}
              />
              <div style={{ position: "relative", zIndex: 4 }}>
                <p style={{ fontSize: 14, fontWeight: "700", color: "#fff", marginBottom: 3 }}>{t(tool.label, tool.labelEn)}</p>
                <p style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.55)" }}>{t(tool.sub, tool.subEn)}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Floating Help — hidden on mobile: it overlaps the fixed 60px bottom nav and has no action */}
      <button
        style={{
          position: "fixed",
          bottom: 24,
          right: 24,
          width: 44,
          height: 44,
          borderRadius: "50%",
          background: tokens.card,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          cursor: "pointer",
          display: isMobile ? "none" : "flex",
          alignItems: "center",
          justifyContent: "center",
          color: tokens.textAlpha(0.7),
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
