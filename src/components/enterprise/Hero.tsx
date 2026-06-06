"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
  const active = HERO_TABS.find((t) => t.id === activeTab) ?? HERO_TABS[0];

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

        {/* Headline — swaps based on active tab */}
        <AnimatePresence mode="wait">
          <motion.h1
            key={`headline-${activeTab}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.45, ease: tokens.easeOut }}
            style={{
              fontSize: "clamp(44px, 7vw, 92px)",
              fontWeight: 900,
              lineHeight: 1.05,
              letterSpacing: "-0.025em",
              margin: 0,
              color: tokens.text,
            }}
          >
            <HeadlineFor tab={active.id} />
          </motion.h1>
        </AnimatePresence>

        {/* Sub — swaps based on active tab */}
        <AnimatePresence mode="wait">
          <motion.p
            key={`sub-${activeTab}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.4, delay: 0.05, ease: tokens.easeOut }}
            style={{
              marginTop: 24,
              fontSize: "clamp(15px, 1.4vw, 18px)",
              lineHeight: 1.75,
              color: tokens.textMuted,
              maxWidth: 780,
              marginInline: "auto",
            }}
          >
            <SubFor tab={active.id} />
          </motion.p>
        </AnimatePresence>

        {/* Centered swapping mockup */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.0, delay: 0.4, ease: tokens.easeOut }}
          style={{
            marginTop: 56,
            display: "flex",
            justifyContent: "center",
            position: "relative",
            minHeight: 460,
          }}
        >
          <AnimatePresence mode="wait">
            <HeroMockupForTab key={activeTab} tab={active.id} onCTA={onPrimaryCTA} />
          </AnimatePresence>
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
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 18px",
                    borderRadius: 999,
                    background: isActive ? tokens.purpleGradient : "transparent",
                    border: "none",
                    color: isActive ? "#fff" : tokens.textMuted,
                    fontSize: 13,
                    fontWeight: isActive ? 600 : 500,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    transition: "all 0.25s",
                    fontFamily: "inherit",
                    boxShadow: isActive ? "0 6px 18px rgba(107,78,255,0.4)" : "none",
                  }}
                >
                  <Icon color={isActive ? "#fff" : tokens.textSubtle} />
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

// ── Headline + sub copy per tab ────────────────────────────────────────────────

function HeadlineFor({ tab }: { tab: string }) {
  const gradient = {
    background: "linear-gradient(120deg, #ffffff 0%, #b8a4ff 50%, #6B4EFF 100%)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
    backgroundClip: "text",
  } as const;

  switch (tab) {
    case "hero-img":
      return (
        <>
          AI 重塑<br />
          <span style={gradient}>电商内容生产力</span>
        </>
      );
    case "detail":
      return (
        <>
          一键生成<br />
          <span style={gradient}>高转化详情页</span>
        </>
      );
    case "video":
      return (
        <>
          上传即得<br />
          <span style={gradient}>爆款短视频</span>
        </>
      );
    case "translate":
      return (
        <>
          一份素材<br />
          <span style={gradient}>覆盖全球电商</span>
        </>
      );
    case "toolkit":
      return (
        <>
          一站式<br />
          <span style={gradient}>AI 工具矩阵</span>
        </>
      );
    default:
      return null;
  }
}

function SubFor({ tab }: { tab: string }) {
  switch (tab) {
    case "hero-img":
      return <>没有影棚，没有设计师，也能日产 100 套爆款电商素材。上传产品图，SZYQ AI 自动生成主图、详情页、短视频，覆盖全网主流平台。</>;
    case "detail":
      return <>把产品信息丢给 AI，自动产出符合平台规范的高转化详情页：八大版块、自动排版、卖点提炼、风格统一，分钟级出稿。</>;
    case "video":
      return <>从脚本撰写到分镜剪辑全程自动化，SeedDance + Veo3 双引擎产出多版本短视频，让带货团队边卖边沉淀爆款素材。</>;
    case "translate":
      return <>多模态翻译同步适配平台版式，主图、视频、文案一键转换至 Shopee、TikTok Shop、Amazon 等海外平台。</>;
    case "toolkit":
      return <>AI 抠图、超清放大、局部重绘、智能延展、场景替换、商品换色——12 款电商专属工具，按场景调用即可。</>;
    default:
      return null;
  }
}

// ── Mockup variants ────────────────────────────────────────────────────────────

function HeroMockupForTab({ tab, onCTA }: { tab: string; onCTA: () => void }) {
  const wrapper = {
    initial: { opacity: 0, y: 12, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -8, scale: 0.98 },
    transition: { duration: 0.45, ease: tokens.easeOut },
  } as const;

  switch (tab) {
    case "hero-img":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <StudioMockup onCTA={onCTA} />
        </motion.div>
      );
    case "detail":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <DetailPageMockup onCTA={onCTA} />
        </motion.div>
      );
    case "video":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <VideoEditorMockup onCTA={onCTA} />
        </motion.div>
      );
    case "translate":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <TranslateMockup onCTA={onCTA} />
        </motion.div>
      );
    case "toolkit":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <ToolkitMockup onCTA={onCTA} />
        </motion.div>
      );
    default:
      return null;
  }
}

// Shared frame container
function MockupFrame({
  topLeft,
  topRight,
  rightBadge,
  rightBadgeColor = "#7FE19B",
  onCTA,
  children,
}: {
  topLeft: React.ReactNode;
  topRight: React.ReactNode;
  rightBadge: React.ReactNode;
  rightBadgeColor?: string;
  onCTA: () => void;
  children: React.ReactNode;
}) {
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
        {topLeft}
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
        {topRight}
      </div>

      {children}

      {/* Right badge */}
      <div
        style={{
          position: "absolute",
          top: "44%",
          right: "6%",
          padding: "6px 12px",
          borderRadius: 999,
          background: "rgba(20,20,38,0.86)",
          border: `1px solid ${rightBadgeColor}55`,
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
            background: rightBadgeColor,
            boxShadow: `0 0 8px ${rightBadgeColor}b3`,
          }}
        />
        {rightBadge}
      </div>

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

// 1. Studio (商品主图) — product photo in subject-detection frame
function StudioMockup({ onCTA }: { onCTA: () => void }) {
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <CameraIcon color={tokens.purpleSoft} />
          <span>商品主体 已识别</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>SZYQ · 主图引擎</div>
          <div>构图 · 光影 · 配色</div>
        </>
      }
      rightBadge="电商可用"
    >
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
        }}
      >
        <svg viewBox="0 0 120 160" style={{ width: "62%", margin: "16% auto 0", display: "block" }} aria-hidden>
          <defs>
            <linearGradient id="garment-hero" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#cf99a8" />
              <stop offset="1" stopColor="#a87687" />
            </linearGradient>
          </defs>
          <path
            d="M48 18 Q60 8 72 18 L84 30 L96 38 L92 56 L88 64 L92 156 L28 156 L32 64 L28 56 L24 38 L36 30 Z"
            fill="url(#garment-hero)"
          />
          <circle cx="60" cy="56" r="2.5" fill="rgba(80,40,55,0.7)" />
          <circle cx="60" cy="74" r="2.5" fill="rgba(80,40,55,0.7)" />
          <circle cx="60" cy="92" r="2.5" fill="rgba(80,40,55,0.7)" />
          <rect x="44" y="100" width="32" height="6" rx="1" fill="rgba(80,40,55,0.55)" />
        </svg>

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
    </MockupFrame>
  );
}

// 2. Detail page generation — stacked sections being generated
function DetailPageMockup({ onCTA }: { onCTA: () => void }) {
  const sections = [
    { label: "首图 Banner", state: "done", color: "#7FE19B" },
    { label: "产品大图", state: "done", color: "#7FE19B" },
    { label: "卖点提炼", state: "done", color: "#7FE19B" },
    { label: "材质细节", state: "doing", color: tokens.purpleSoft },
    { label: "场景示意", state: "doing", color: tokens.purpleSoft },
    { label: "搭配推荐", state: "doing", color: tokens.purpleSoft },
    { label: "尺码说明", state: "queued", color: tokens.textFaint },
    { label: "店铺保障", state: "queued", color: tokens.textFaint },
  ];

  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <SparkleIcon color={tokens.purpleSoft} />
          <span>智能排版中</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>SZYQ · 详情页引擎</div>
          <div>八大版块 · 全自动</div>
        </>
      }
      rightBadge="已生成 6 / 8"
      rightBadgeColor={tokens.purpleSoft}
    >
      <div
        style={{
          position: "absolute",
          top: "18%",
          left: "12%",
          width: "44%",
          maxHeight: "64%",
          borderRadius: 14,
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.07)",
          padding: 14,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {sections.map((s) => (
          <div
            key={s.label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 10px",
              borderRadius: 8,
              background: s.state === "done" ? "rgba(127,225,155,0.06)" : "rgba(255,255,255,0.03)",
              border: `1px solid ${s.color}22`,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: s.color,
                boxShadow: s.state === "doing" ? `0 0 8px ${s.color}b3` : "none",
              }}
            />
            <span style={{ fontSize: 11.5, color: tokens.text, fontWeight: 500, flex: 1 }}>{s.label}</span>
            <span style={{ fontSize: 10, color: s.color, fontWeight: 600 }}>
              {s.state === "done" ? "已完成" : s.state === "doing" ? "生成中" : "排队"}
            </span>
          </div>
        ))}
      </div>
    </MockupFrame>
  );
}

// 3. Video editor — preview + timeline
function VideoEditorMockup({ onCTA }: { onCTA: () => void }) {
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <VideoIcon color={tokens.purpleSoft} />
          <span>分镜脚本生成中</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>SZYQ · 视频引擎</div>
          <div>SeedDance + Veo3</div>
        </>
      }
      rightBadge="30 秒成片"
    >
      {/* Preview area */}
      <div
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          width: "48%",
          aspectRatio: "16 / 10",
          borderRadius: 12,
          background: "linear-gradient(180deg, #1d2735, #0e1620)",
          overflow: "hidden",
          boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
        }}
      >
        {/* Play button */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: 48,
            height: 48,
            borderRadius: "50%",
            background: tokens.purpleGradient,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: `0 8px 28px ${tokens.purpleGlow}`,
          }}
        >
          <svg width="18" height="18" fill="#fff" viewBox="0 0 24 24">
            <polygon points="5 3 19 12 5 21 5 3" />
          </svg>
        </div>
        {/* Caption text */}
        <div
          style={{
            position: "absolute",
            top: 10,
            left: 10,
            padding: "3px 8px",
            borderRadius: 6,
            background: "rgba(0,0,0,0.6)",
            fontSize: 9.5,
            color: "#fff",
            fontWeight: 600,
            letterSpacing: 0.5,
          }}
        >
          DRAFT · 03
        </div>
      </div>

      {/* Clip column */}
      <div
        style={{
          position: "absolute",
          top: "20%",
          right: "8%",
          width: "28%",
          maxHeight: "60%",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {[
          { label: "开篇钩子", w: "100%", c: "#7FE19B" },
          { label: "卖点 01", w: "82%", c: tokens.purpleSoft },
          { label: "卖点 02", w: "60%", c: tokens.purpleSoft },
          { label: "促销 CTA", w: "0%", c: tokens.textFaint },
        ].map((row, i) => (
          <div
            key={i}
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.05)",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: tokens.text, marginBottom: 6 }}>{row.label}</div>
            <div style={{ height: 3, borderRadius: 1.5, background: "rgba(255,255,255,0.08)" }}>
              <div style={{ width: row.w, height: "100%", background: row.c, borderRadius: 1.5 }} />
            </div>
          </div>
        ))}
      </div>

      {/* Timeline strip */}
      <div
        style={{
          position: "absolute",
          bottom: "22%",
          left: "10%",
          right: "10%",
          height: 14,
          display: "flex",
          gap: 4,
          alignItems: "stretch",
        }}
      >
        {[1, 1, 0.8, 1, 1.2, 0.6, 1, 0.9, 1, 0.5, 0.7].map((h, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              borderRadius: 2,
              background: i === 4 ? tokens.purple : i < 4 ? "rgba(155,107,255,0.5)" : "rgba(255,255,255,0.10)",
              transform: `scaleY(${h})`,
            }}
          />
        ))}
      </div>
    </MockupFrame>
  );
}

// 4. Translate — multiple language versions of same product
function TranslateMockup({ onCTA }: { onCTA: () => void }) {
  const langs = [
    { code: "EN", label: "Pink Tweed Dress", platform: "TikTok Shop", flag: "🇺🇸" },
    { code: "JP", label: "ピンクツイードワンピース", platform: "Rakuten", flag: "🇯🇵" },
    { code: "KR", label: "핑크 트위드 원피스", platform: "Coupang", flag: "🇰🇷" },
    { code: "MS", label: "Gaun Tweed Merah Jambu", platform: "Shopee", flag: "🇲🇾" },
  ];
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <GlobeIcon color={tokens.purpleSoft} />
          <span>多语言翻译中</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>SZYQ · 多语言</div>
          <div>本地化适配</div>
        </>
      }
      rightBadge="12 种语言"
      rightBadgeColor={tokens.purpleSoft}
    >
      <div
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          right: "26%",
          maxHeight: "62%",
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 10,
        }}
      >
        {langs.map((l) => (
          <div
            key={l.code}
            style={{
              borderRadius: 12,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.07)",
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 14 }}>{l.flag}</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: 0.8,
                  color: tokens.purpleSoft,
                  background: "rgba(107,78,255,0.14)",
                  border: "1px solid rgba(107,78,255,0.28)",
                  padding: "2px 6px",
                  borderRadius: 4,
                }}
              >
                {l.code}
              </span>
              <span style={{ marginLeft: "auto", fontSize: 9.5, color: tokens.textFaint }}>{l.platform}</span>
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: tokens.text, lineHeight: 1.4 }}>{l.label}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
              <div style={{ height: 3, borderRadius: 1.5, background: "rgba(155,107,255,0.36)", width: "92%" }} />
              <div style={{ height: 3, borderRadius: 1.5, background: "rgba(155,107,255,0.24)", width: "76%" }} />
              <div style={{ height: 3, borderRadius: 1.5, background: "rgba(155,107,255,0.16)", width: "54%" }} />
            </div>
          </div>
        ))}
      </div>
    </MockupFrame>
  );
}

// 5. Toolkit — 8-icon grid of AI tools
function ToolkitMockup({ onCTA }: { onCTA: () => void }) {
  const tools = [
    { label: "AI 抠图", state: "ready" },
    { label: "超清放大", state: "ready" },
    { label: "局部重绘", state: "ready" },
    { label: "智能延展", state: "ready" },
    { label: "场景替换", state: "ready" },
    { label: "商品换色", state: "ready" },
    { label: "图片翻译", state: "ready" },
    { label: "去水印", state: "ready" },
  ];
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <LayersIcon color={tokens.purpleSoft} />
          <span>工具矩阵 已就绪</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>SZYQ · 工具集</div>
          <div>按需调用</div>
        </>
      }
      rightBadge="12 款工具"
      rightBadgeColor={tokens.purpleSoft}
    >
      <div
        style={{
          position: "absolute",
          top: "18%",
          left: "10%",
          right: "20%",
          maxHeight: "66%",
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 10,
        }}
      >
        {tools.map((t, i) => (
          <div
            key={t.label}
            style={{
              aspectRatio: "1 / 1",
              borderRadius: 12,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.07)",
              padding: 10,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                background: `radial-gradient(circle at 50% 30%, rgba(${107 + (i % 4) * 12},${78 + (i % 4) * 8},255,0.18) 0%, transparent 65%)`,
              }}
            />
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: "linear-gradient(135deg, rgba(107,78,255,0.32), rgba(155,107,255,0.12))",
                border: "1px solid rgba(107,78,255,0.36)",
                position: "relative",
                zIndex: 1,
              }}
            />
            <div style={{ fontSize: 10.5, fontWeight: 600, color: tokens.text, position: "relative", zIndex: 1 }}>{t.label}</div>
          </div>
        ))}
      </div>
    </MockupFrame>
  );
}
