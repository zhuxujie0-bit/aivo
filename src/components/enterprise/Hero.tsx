"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { tokens } from "./shared/tokens";
import { COPY, HERO_TABS } from "./shared/data";
import { PrimaryCTA } from "./shared/CTAButton";
import { CameraIcon, SparkleIcon, VideoIcon, GlobeIcon, LayersIcon } from "./shared/icons";

const ICONS = {
  camera: CameraIcon,
  sparkle: SparkleIcon,
  video: VideoIcon,
  globe: GlobeIcon,
  layers: LayersIcon,
};

export function Hero({ onPrimaryCTA }: { onPrimaryCTA: () => void; onSecondaryCTA?: () => void }) {
  const [activeTab, setActiveTab] = useState(HERO_TABS[0].id);
  return (
    <section
      id="hero"
      style={{
        position: "relative",
        background: tokens.bg,
        padding: "clamp(120px, 14vh, 160px) 24px 32px",
        overflow: "hidden",
        minHeight: "100vh",
      }}
    >
      {/* Background dot grid */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
          maskImage: "radial-gradient(ellipse 90% 70% at 50% 40%, #000 30%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(ellipse 90% 70% at 50% 40%, #000 30%, transparent 80%)",
        }}
      />
      {/* Purple glow */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: "5%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 900,
          height: 900,
          maxWidth: "120vw",
          background: "radial-gradient(circle, rgba(107,78,255,0.28) 0%, transparent 60%)",
          filter: "blur(20px)",
          pointerEvents: "none",
        }}
      />

      <div style={{ position: "relative", maxWidth: 1180, margin: "0 auto", textAlign: "center" }}>
        {/* Eyebrow pill */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1, ease: tokens.easeOut }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "8px 16px",
            borderRadius: 999,
            background: "rgba(107,78,255,0.10)",
            border: "1px solid rgba(107,78,255,0.28)",
            color: tokens.purpleSoft,
            fontSize: 13,
            fontWeight: 500,
            letterSpacing: 0.4,
            backdropFilter: "blur(8px)",
            marginBottom: 28,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: tokens.purple,
              boxShadow: `0 0 12px ${tokens.purpleGlow}`,
            }}
          />
          {COPY.hero.eyebrowPill}
        </motion.div>

        {/* Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: 0.2, ease: tokens.easeOut }}
          style={{
            fontSize: "clamp(44px, 7vw, 92px)",
            fontWeight: 900,
            lineHeight: 1.05,
            letterSpacing: "-0.025em",
            margin: 0,
            color: tokens.text,
          }}
        >
          AI 重塑<br />
          <span style={{
            background: "linear-gradient(120deg, #ffffff 0%, #b8a4ff 50%, #6B4EFF 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}>电商内容生产力</span>
        </motion.h1>

        {/* Sub */}
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.4, ease: tokens.easeOut }}
          style={{
            marginTop: 24,
            fontSize: "clamp(15px, 1.4vw, 18px)",
            lineHeight: 1.75,
            color: tokens.textMuted,
            maxWidth: 780,
            marginInline: "auto",
          }}
        >
          没有影棚，没有设计师，也能日产 100 套爆款电商素材。上传产品图，SZYQ AI 自动生成主图、详情页、短视频，覆盖全网主流平台。
        </motion.p>

        {/* Centered product mockup */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.0, delay: 0.6, ease: tokens.easeOut }}
          style={{
            marginTop: 56,
            display: "flex",
            justifyContent: "center",
            position: "relative",
          }}
        >
          <HeroStudioMockup onCTA={onPrimaryCTA} />
        </motion.div>

        {/* Bottom feature tab strip */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.9, ease: tokens.easeOut }}
          style={{
            marginTop: 36,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            role="tablist"
            style={{
              display: "flex",
              gap: 0,
              padding: 6,
              borderRadius: 999,
              background: "rgba(20,20,38,0.78)",
              border: "1px solid rgba(255,255,255,0.06)",
              backdropFilter: "blur(12px)",
              boxShadow: "0 10px 40px rgba(0,0,0,0.4)",
              maxWidth: "100%",
              overflowX: "auto",
            }}
            className="hero-tab-strip"
          >
            {HERO_TABS.map((tab) => {
              const Icon = ICONS[tab.iconKey as keyof typeof ICONS];
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 18px",
                    borderRadius: 999,
                    background: active ? tokens.purpleGradient : "transparent",
                    border: "none",
                    color: active ? "#fff" : tokens.textMuted,
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    transition: "all 0.25s",
                    fontFamily: "inherit",
                    boxShadow: active ? "0 6px 18px rgba(107,78,255,0.4)" : "none",
                  }}
                >
                  <Icon color={active ? "#fff" : tokens.textSubtle} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </motion.div>
      </div>

      <style>{`
        .hero-tab-strip::-webkit-scrollbar { display: none; }
        .hero-tab-strip { scrollbar-width: none; -ms-overflow-style: none; }
        @media (max-width: 720px) {
          .hero-tab-strip button { padding: 9px 14px !important; font-size: 12px !important; }
        }
      `}</style>
    </section>
  );
}

function HeroStudioMockup({ onCTA }: { onCTA: () => void }) {
  return (
    <div
      style={{
        position: "relative",
        width: "min(720px, 100%)",
        aspectRatio: "16 / 11",
        borderRadius: 24,
        background: "linear-gradient(180deg, rgba(26,26,46,0.95), rgba(12,12,28,0.95))",
        border: "1px solid rgba(107,78,255,0.22)",
        padding: 28,
        boxShadow: "0 32px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(107,78,255,0.06) inset",
        overflow: "hidden",
      }}
    >
      {/* Corner overlays */}
      <div
        style={{
          position: "absolute",
          top: 22,
          left: 24,
          display: "flex",
          alignItems: "center",
          gap: 8,
          color: tokens.purpleSoft,
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: 1.5,
        }}
      >
        <CameraIcon color={tokens.purpleSoft} />
        <span>商品主体 已识别</span>
      </div>
      <div
        style={{
          position: "absolute",
          top: 22,
          right: 24,
          textAlign: "right",
          color: tokens.textSubtle,
          fontSize: 10.5,
          lineHeight: 1.7,
          letterSpacing: 1,
        }}
      >
        <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>SZYQ · 主图引擎</div>
        <div>构图 · 光影 · 配色</div>
      </div>

      {/* Center product card */}
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "44%",
          aspectRatio: "3 / 4",
          maxHeight: "78%",
          borderRadius: 14,
          background: "linear-gradient(180deg, rgba(245,222,233,0.96), rgba(217,196,210,0.92))",
          overflow: "hidden",
          boxShadow: "0 24px 60px rgba(0,0,0,0.35)",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          padding: 0,
        }}
      >
        {/* Stylized product silhouette */}
        <svg viewBox="0 0 120 160" style={{ width: "62%", marginBottom: "6%" }} aria-hidden>
          <defs>
            <linearGradient id="garment" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#cf99a8" />
              <stop offset="1" stopColor="#a87687" />
            </linearGradient>
          </defs>
          <path
            d="M48 18 Q60 8 72 18 L84 30 L96 38 L92 56 L88 64 L92 156 L28 156 L32 64 L28 56 L24 38 L36 30 Z"
            fill="url(#garment)"
          />
          <circle cx="60" cy="56" r="2.5" fill="rgba(80,40,55,0.7)" />
          <circle cx="60" cy="74" r="2.5" fill="rgba(80,40,55,0.7)" />
          <circle cx="60" cy="92" r="2.5" fill="rgba(80,40,55,0.7)" />
          <rect x="44" y="100" width="32" height="6" rx="1" fill="rgba(80,40,55,0.55)" />
        </svg>

        {/* Subject-detection frame */}
        <div
          style={{
            position: "absolute",
            inset: "8% 16%",
            borderRadius: 8,
            border: `2px solid ${tokens.purple}`,
            boxShadow: `0 0 24px ${tokens.purpleGlow}`,
            pointerEvents: "none",
          }}
        />
      </div>

      {/* Studio quality badge */}
      <div
        style={{
          position: "absolute",
          top: "45%",
          right: "8%",
          padding: "6px 12px",
          borderRadius: 999,
          background: "rgba(20,20,38,0.86)",
          border: "1px solid rgba(107,78,255,0.32)",
          color: "#fff",
          fontSize: 11.5,
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          backdropFilter: "blur(8px)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: "#7FE19B",
            boxShadow: "0 0 8px rgba(127,225,155,0.7)",
          }}
        />
        电商可用
      </div>

      {/* CTA button at bottom */}
      <div
        style={{
          position: "absolute",
          bottom: 28,
          left: "50%",
          transform: "translateX(-50%)",
        }}
      >
        <PrimaryCTA onClick={onCTA}>{COPY.hero.primaryCTA}</PrimaryCTA>
      </div>
    </div>
  );
}
