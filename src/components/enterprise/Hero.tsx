"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { tokens } from "./shared/tokens";
import { COPY, HERO_TABS } from "./shared/data";
import { PrimaryCTA, SecondaryCTA } from "./shared/CTAButton";
import { useI18n } from "@/components/uiPrefs";
import {
  CameraIcon,
  SparkleIcon,
  VideoIcon,
  GlobeIcon,
  LayersIcon,
  RefreshIcon,
  ChartIcon,
  HeartIcon,
  DatabaseIcon,
} from "./shared/icons";

const ICONS = {
  camera: CameraIcon,
  sparkle: SparkleIcon,
  video: VideoIcon,
  globe: GlobeIcon,
  layers: LayersIcon,
  refresh: RefreshIcon,
  chart: ChartIcon,
  heart: HeartIcon,
  database: DatabaseIcon,
};

export function Hero({ onPrimaryCTA }: { onPrimaryCTA: () => void; onSecondaryCTA?: () => void }) {
  const [activeTab, setActiveTab] = useState(HERO_TABS[0].id);
  const active = HERO_TABS.find((t) => t.id === activeTab) ?? HERO_TABS[0];

  return (
    <section
      id="hero"
      style={{
        position: "relative",
        background: "transparent",
        padding: "clamp(120px, 14vh, 160px) 24px 32px",
        overflow: "hidden",
        minHeight: "100vh",
      }}
    >
      {/* Soft indigo wash behind the headline — kept subtle so it lifts the type
          without muddying the 3D board that now renders behind the hero. */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: "2%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 820,
          height: 720,
          maxWidth: "120vw",
          zIndex: 1,
          background: "radial-gradient(ellipse 60% 50% at 50% 40%, rgba(var(--et-accent-rgb),0.12) 0%, transparent 65%)",
          filter: "blur(24px)",
          pointerEvents: "none",
        }}
      />

      <div style={{ position: "relative", zIndex: 2, maxWidth: 1180, margin: "0 auto", textAlign: "center" }}>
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
            background: "rgba(var(--et-accent-rgb),0.10)",
            border: "1px solid rgba(var(--et-accent-rgb),0.28)",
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
              fontSize: "clamp(44px, 7vw, 96px)",
              fontWeight: 680,
              lineHeight: 1.02,
              letterSpacing: "-0.04em",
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

        {/* Primary CTA row — VectrFL-style prominent actions under the headline */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.28, ease: tokens.easeOut }}
          style={{
            marginTop: 36,
            display: "flex",
            gap: 14,
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <PrimaryCTA onClick={onPrimaryCTA}>{COPY.hero.primaryCTA}</PrimaryCTA>
          <SecondaryCTA
            onClick={() => {
              const el = document.getElementById("services");
              el?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            {COPY.hero.secondaryCTA}
          </SecondaryCTA>
        </motion.div>

        {/* Centered swapping mockup */}
        <motion.div
          className="hero-mockup-stage"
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
          <div className="hero-tab-strip-wrap" style={{ position: "relative", maxWidth: "100%" }}>
          <div
            role="tablist"
            style={{
              display: "flex",
              gap: 0,
              padding: 6,
              borderRadius: 999,
              // Theme-reactive frosted bar (was hardcoded white → a glaring white strip
              // with unreadable labels on the dark brand canvas). --et-surface flips dark;
              // inactive tab labels use tokens.textMuted so they read in either theme.
              background: tokens.card,
              border: "1px solid rgba(var(--et-ink-rgb),0.08)",
              backdropFilter: "blur(16px) saturate(140%)",
              WebkitBackdropFilter: "blur(16px) saturate(140%)",
              boxShadow: "0 12px 40px -16px rgba(38,49,107,0.28), inset 0 1px 0 rgba(var(--et-ink-rgb),0.12)",
              maxWidth: "100%",
              overflowX: "auto",
              WebkitOverflowScrolling: "touch",
              scrollSnapType: "x mandatory",
              scrollPaddingLeft: 8,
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
                    position: "relative",
                    display: "inline-flex",
                    flexShrink: 0,
                    scrollSnapAlign: "start",
                    alignItems: "center",
                    gap: 6,
                    padding: "9px 14px",
                    borderRadius: 999,
                    background: isActive ? tokens.purpleGradient : "transparent",
                    border: "none",
                    color: isActive ? "#fff" : tokens.textMuted,
                    fontSize: 12.5,
                    fontWeight: isActive ? 600 : 500,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    transition: "all 0.25s",
                    fontFamily: "inherit",
                    boxShadow: isActive ? "0 6px 18px rgba(var(--et-accent-rgb),0.4)" : "none",
                  }}
                >
                  <Icon color={isActive ? "#fff" : tokens.textSubtle} />
                  {tab.label}
                  {tab.comingSoon && (
                    <span
                      style={{
                        position: "absolute",
                        top: -6,
                        right: -2,
                        padding: "2px 6px",
                        borderRadius: 999,
                        background: "linear-gradient(135deg, #f59e0b, #f97316)",
                        color: "#fff",
                        fontSize: 8.5,
                        fontWeight: 700,
                        letterSpacing: 0.4,
                        boxShadow: "0 4px 10px rgba(245,158,11,0.5)",
                      }}
                    >
                      SOON
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {/* Right-edge fade hint — only visible on mobile to suggest horizontal scroll */}
          <div aria-hidden className="hero-tab-strip-fade" />
          </div>
        </motion.div>
      </div>

      <style>{`
        .hero-tab-strip::-webkit-scrollbar { display: none; }
        .hero-tab-strip { scrollbar-width: none; -ms-overflow-style: none; }
        .hero-tab-strip-wrap { position: relative; }
        .hero-tab-strip-fade {
          position: absolute; top: 0; right: 0; bottom: 0; width: 56px;
          pointer-events: none;
          background: linear-gradient(90deg, transparent 0%, var(--et-bg) 80%);
          border-radius: 0 999px 999px 0;
          display: none;
        }
        @media (max-width: 720px) {
          .hero-tab-strip button { padding: 9px 14px !important; font-size: 12px !important; }
          .hero-tab-strip-fade { display: block; }
        }
        @media (max-width: 640px) {
          /* Mobile: stage no longer clamps to a fixed letterbox height; mockups grow with content */
          .hero-mockup-stage { min-height: 0 !important; margin-top: 32px !important; }
        }
        @media (max-width: 480px) {
          /* Tighter on small phones — give 2.5 tabs visible so the cut-off pill teases scroll */
          .hero-tab-strip button { padding: 8px 12px !important; font-size: 11.5px !important; gap: 5px !important; }
          .hero-mockup-stage { margin-top: 24px !important; }
        }
      `}</style>
    </section>
  );
}

// ── Headline + sub copy per tab ────────────────────────────────────────────────

function HeadlineFor({ tab }: { tab: string }) {
  switch (tab) {
    case "hero-img":
      return (
        <>
          AI 重塑<br />
          <span className="szyq-glow">电商内容生产力</span>
        </>
      );
    case "detail":
      return (
        <>
          一键生成<br />
          <span className="szyq-glow">高转化详情页</span>
        </>
      );
    case "video":
      return (
        <>
          上传即得<br />
          <span className="szyq-glow">爆款短视频</span>
        </>
      );
    case "translate":
      return (
        <>
          一份素材<br />
          <span className="szyq-glow">覆盖全球电商</span>
        </>
      );
    case "toolkit":
      return (
        <>
          一站式<br />
          <span className="szyq-glow">AI 工具矩阵</span>
        </>
      );
    case "repurpose":
      return (
        <>
          一次创作<br />
          <span className="szyq-glow">无限次复用</span>
        </>
      );
    case "content-analyze":
      return (
        <>
          AI 读懂<br />
          <span className="szyq-glow">每一张爆款图</span>
        </>
      );
    case "social-analyze":
      return (
        <>
          实时锁定<br />
          <span className="szyq-glow">全网热点话题</span>
        </>
      );
    case "data-mgmt":
      return (
        <>
          AI 整理<br />
          <span className="szyq-glow">你的素材资产库</span>
        </>
      );
    default:
      return null;
  }
}

function SubFor({ tab }: { tab: string }) {
  switch (tab) {
    case "hero-img":
      return <>没有影棚，没有设计师，也能日产 100 套爆款电商素材。上传产品图，AIVO 自动生成主图、详情页、短视频，覆盖全网主流平台。</>;
    case "detail":
      return <>把产品信息丢给 AI，自动产出符合平台规范的高转化详情页：八大版块、自动排版、卖点提炼、风格统一，分钟级出稿。</>;
    case "video":
      return <>从脚本撰写到分镜剪辑全程自动化，SeedDance + Veo3 双引擎产出多版本短视频，让带货团队边卖边沉淀爆款素材。</>;
    case "translate":
      return <>多模态翻译同步适配平台版式，主图、视频、文案一键转换至 Shopee、TikTok Shop、Amazon 等海外平台。</>;
    case "toolkit":
      return <>AI 抠图、超清放大、局部重绘、智能延展、场景替换、商品换色——12 款电商专属工具，按场景调用即可。</>;
    case "repurpose":
      return <>主图改详情页、详情页拆短视频、短视频出种草笔记——AIVO 一键打通内容形态，让每一份素材产生十倍价值。</>;
    case "content-analyze":
      return <>AI 自动评估画面质量、主体清晰度、卖点突出度与平台合规性，让你在上架前就知道哪张图最有可能爆。</>;
    case "social-analyze":
      return <>同步抓取小红书、抖音、TikTok 等平台的实时热点，AI 自动归类话题、洞察竞品、推荐下一个内容方向。</>;
    case "data-mgmt":
      return <>每一张生成的素材自动归档、自动打标、按场景与平台一键检索，让团队真正享受千级素材库的随用即取。</>;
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
    case "repurpose":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <RepurposeMockup onCTA={onCTA} />
        </motion.div>
      );
    case "content-analyze":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <ContentAnalysisMockup onCTA={onCTA} />
        </motion.div>
      );
    case "social-analyze":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <SocialAnalysisMockup onCTA={onCTA} />
        </motion.div>
      );
    case "data-mgmt":
      return (
        <motion.div {...wrapper} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <DataMgmtMockup onCTA={onCTA} />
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
  comingSoon,
  onCTA,
  children,
}: {
  topLeft: React.ReactNode;
  topRight: React.ReactNode;
  rightBadge: React.ReactNode;
  rightBadgeColor?: string;
  comingSoon?: boolean;
  onCTA: () => void;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div
      className="mockup-frame"
      // The hero product window stays a self-contained DARK island floating on the
      // light page (the Linear/Vercel pattern). data-theme="dark" re-points every
      // --et-* inside the frame to the dark palette, so the mockup's white text and
      // graphite surfaces — all authored against dark tokens — render correctly.
      data-theme="dark"
      style={{
        position: "relative",
        width: "min(720px, 100%)",
        aspectRatio: "16 / 11",
        borderRadius: 24,
        background: "linear-gradient(180deg, #161826, #0c0e18)",
        border: "1px solid rgba(120,139,255,0.18)",
        padding: 28,
        boxShadow: "0 40px 90px -30px rgba(38,49,107,0.45), 0 18px 50px -24px rgba(20,21,26,0.35), 0 0 0 1px rgba(120,139,255,0.08) inset",
        overflow: "hidden",
      }}
    >
      <div className="mockup-header">
      <div
        className="mockup-topleft"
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
        className="mockup-topright"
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
      </div>

      {children}

      {comingSoon && (
        <div
          className="mockup-coming-soon"
          style={{
            position: "absolute",
            top: 22,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "5px 12px",
            borderRadius: 999,
            background: "linear-gradient(135deg, #f59e0b, #f97316)",
            color: "#fff",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: 1,
            boxShadow: "0 8px 24px rgba(245, 158, 11, 0.45)",
            zIndex: 4,
          }}
        >
          ✦ 即将上线
        </div>
      )}

      {/* Right badge */}
      <div
        className="mockup-rightbadge"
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
        className="mockup-cta"
        style={{
          position: "absolute",
          bottom: 28,
          left: "50%",
          transform: "translateX(-50%)",
        }}
      >
        <PrimaryCTA onClick={onCTA}>{t("登录", "Login")}</PrimaryCTA>
      </div>

      <style>{`
        @media (max-width: 640px) {
          .mockup-frame {
            aspect-ratio: auto !important;
            padding: 14px !important;
            border-radius: 18px !important;
            display: flex !important;
            flex-direction: column !important;
          }
          .mockup-header {
            display: flex !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            gap: 8px !important;
            justify-content: space-between !important;
            align-items: flex-start !important;
            margin-bottom: 12px !important;
            order: 0 !important;
          }
          .mockup-topleft, .mockup-topright {
            position: relative !important;
            top: auto !important;
            left: auto !important;
            right: auto !important;
            text-align: left !important;
          }
          .mockup-topright { font-size: 9.5px !important; letter-spacing: 0.8px !important; }
          .mockup-rightbadge { display: none !important; }
          .mockup-coming-soon {
            position: relative !important;
            top: auto !important;
            left: auto !important;
            transform: none !important;
            order: -1 !important;
            margin: 0 auto 10px !important;
          }
          .mockup-cta {
            position: relative !important;
            bottom: auto !important;
            left: auto !important;
            transform: none !important;
            order: 2 !important;
            margin: 18px auto 0 !important;
            text-align: center !important;
          }
          /* Shared flow reset — relative (not static) so nested absolute children stay
             contained within their card; all offsets auto = same normal-flow position. */
          .mockup-flow-block {
            position: relative !important;
            top: auto !important;
            left: auto !important;
            right: auto !important;
            bottom: auto !important;
            max-height: none !important;
            transform: none !important;
          }
        }
        @media (max-width: 480px) {
          .mockup-frame { padding: 12px !important; border-radius: 16px !important; }
          .mockup-header { flex-direction: column !important; gap: 4px !important; }
          .mockup-topright { font-size: 9px !important; }
          .mockup-cta { margin-top: 14px !important; }
        }
      `}</style>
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
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 主图引擎</div>
          <div>构图 · 光影 · 配色</div>
        </>
      }
      rightBadge="电商可用"
    >
      <div
        className="mockup-flow-block studio-card"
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
        <img
          src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg"
          alt="AI-generated premium silk camisole — hero product"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />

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
      <style>{`
        @media (max-width: 640px) {
          .studio-card { width: 60% !important; max-width: 220px !important; margin: 0 auto !important; }
        }
        @media (max-width: 480px) {
          .studio-card { width: 72% !important; max-width: 200px !important; }
        }
      `}</style>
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
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 详情页引擎</div>
          <div>八大版块 · 全自动</div>
        </>
      }
      rightBadge="已生成 6 / 8"
      rightBadgeColor={tokens.purpleSoft}
    >
      <div
        className="mockup-flow-block detail-panel"
        style={{
          position: "absolute",
          top: "18%",
          left: "12%",
          width: "44%",
          maxHeight: "64%",
          borderRadius: 14,
          background: "rgba(var(--et-ink-rgb),0.04)",
          border: "1px solid rgba(var(--et-ink-rgb),0.07)",
          padding: 14,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {sections.map((s) => (
          <div
            key={s.label}
            className="detail-row"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 10px",
              borderRadius: 8,
              background: s.state === "done" ? "rgba(127,225,155,0.06)" : "rgba(var(--et-ink-rgb),0.03)",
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
      <style>{`
        @media (max-width: 640px) {
          .detail-panel { width: auto !important; padding: 12px !important; gap: 8px !important; }
          .detail-row { padding: 7px 10px !important; }
          .detail-row > span:nth-child(2) { font-size: 11px !important; }
        }
        @media (max-width: 480px) {
          .detail-panel { gap: 6px !important; }
          .detail-row > span:nth-child(2) { font-size: 10.5px !important; }
        }
      `}</style>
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
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 视频引擎</div>
          <div>SeedDance + Veo3</div>
        </>
      }
      rightBadge="30 秒成片"
    >
      {/* Preview area */}
      <div
        className="mockup-flow-block video-preview"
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
        <img
          src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-video-storyboard.jpg"
          alt=""
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.85,
          }}
        />
        <div
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(13,13,26,0.0) 0%, rgba(13,13,26,0.55) 100%)",
          }}
        />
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
        className="mockup-flow-block video-clips"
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
              background: "rgba(var(--et-ink-rgb),0.04)",
              border: "1px solid rgba(var(--et-ink-rgb),0.05)",
            }}
          >
            <div className="clip-label" style={{ fontSize: 11, fontWeight: 600, color: tokens.text, marginBottom: 6 }}>{row.label}</div>
            <div style={{ height: 3, borderRadius: 1.5, background: "rgba(var(--et-ink-rgb),0.08)" }}>
              <div style={{ width: row.w, height: "100%", background: row.c, borderRadius: 1.5 }} />
            </div>
          </div>
        ))}
      </div>

      {/* Timeline strip */}
      <div
        className="mockup-flow-block video-timeline"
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
              background: i === 4 ? tokens.purple : i < 4 ? "rgba(var(--et-accent-rgb),0.5)" : "rgba(var(--et-ink-rgb),0.10)",
              transform: `scaleY(${h})`,
            }}
          />
        ))}
      </div>
      <style>{`
        @media (max-width: 640px) {
          .video-preview { width: 100% !important; max-width: 360px !important; margin: 0 auto !important; }
          .video-clips { width: 100% !important; margin-top: 10px !important; }
          .video-timeline { width: 100% !important; margin-top: 10px !important; height: 14px !important; }
        }
        @media (max-width: 480px) {
          .video-preview { max-width: 300px !important; }
          .video-clips .clip-label { font-size: 10.5px !important; }
        }
      `}</style>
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
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 多语言</div>
          <div>本地化适配</div>
        </>
      }
      rightBadge="12 种语言"
      rightBadgeColor={tokens.purpleSoft}
    >
      <div
        className="mockup-flow-block translate-grid"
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
              background: "rgba(var(--et-ink-rgb),0.04)",
              border: "1px solid rgba(var(--et-ink-rgb),0.07)",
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
                  background: "rgba(var(--et-accent-rgb),0.14)",
                  border: "1px solid rgba(var(--et-accent-rgb),0.28)",
                  padding: "2px 6px",
                  borderRadius: 4,
                }}
              >
                {l.code}
              </span>
              <span style={{ marginLeft: "auto", fontSize: 9.5, color: tokens.textFaint }}>{l.platform}</span>
            </div>
            <div className="translate-card-label" style={{ fontSize: 11.5, fontWeight: 600, color: tokens.text, lineHeight: 1.4 }}>{l.label}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
              <div style={{ height: 3, borderRadius: 1.5, background: "rgba(var(--et-accent-rgb),0.36)", width: "92%" }} />
              <div style={{ height: 3, borderRadius: 1.5, background: "rgba(var(--et-accent-rgb),0.24)", width: "76%" }} />
              <div style={{ height: 3, borderRadius: 1.5, background: "rgba(var(--et-accent-rgb),0.16)", width: "54%" }} />
            </div>
          </div>
        ))}
      </div>
      <style>{`
        @media (max-width: 640px) {
          .translate-grid { width: auto !important; gap: 8px !important; }
          .translate-grid > div { padding: 10px !important; }
          .translate-card-label { font-size: 11px !important; }
        }
        @media (max-width: 480px) {
          .translate-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </MockupFrame>
  );
}

// 6. Repurpose — one source → many destinations (coming soon)
function RepurposeMockup({ onCTA }: { onCTA: () => void }) {
  const outputs = [
    { label: "主图", w: "32%", h: "26%", style: { top: "22%", left: "8%" } },
    { label: "详情页", w: "28%", h: "32%", style: { top: "20%", right: "8%" } },
    { label: "短视频", w: "30%", h: "24%", style: { bottom: "26%", left: "10%" } },
    { label: "种草笔记", w: "30%", h: "26%", style: { bottom: "26%", right: "10%" } },
  ];
  const REUSE_THUMBS: Record<string, string> = {
    "主图":    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-shelf.jpg",
    "详情页":  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-detail-garment.jpg",
    "短视频":  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-reuse-video.jpg",
    "种草笔记": "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-reuse-note.jpg",
  };
  return (
    <MockupFrame
      onCTA={onCTA}
      comingSoon
      topLeft={
        <>
          <RefreshIcon color={tokens.purpleSoft} />
          <span>智能复用引擎</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 内容复用</div>
          <div>一稿多形态</div>
        </>
      }
      rightBadge="敬请期待"
      rightBadgeColor="#f59e0b"
    >
      {/* Center source */}
      <div
        className="mockup-flow-block repurpose-center"
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 88,
          height: 88,
          borderRadius: 14,
          background: tokens.purpleGradient,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 12px 36px ${tokens.purpleGlow}`,
          zIndex: 2,
          overflow: "hidden",
        }}
      >
        <img
          src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg"
          alt=""
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.55,
          }}
        />
        <div style={{ fontSize: 11, color: "#fff", fontWeight: 700, textAlign: "center", lineHeight: 1.3, position: "relative", zIndex: 1, textShadow: "0 1px 4px rgba(0,0,0,0.55)" }}>
          源素材
          <br />
          <span style={{ fontSize: 9, opacity: 0.9 }}>1 张产品图</span>
        </div>
      </div>

      {/* Animated connection lines */}
      <svg
        className="repurpose-lines"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.32 }}
        aria-hidden
      >
        <line x1="50" y1="50" x2="22" y2="34" stroke={tokens.purpleSoft} strokeWidth="0.3" strokeDasharray="1 1" />
        <line x1="50" y1="50" x2="78" y2="34" stroke={tokens.purpleSoft} strokeWidth="0.3" strokeDasharray="1 1" />
        <line x1="50" y1="50" x2="25" y2="78" stroke={tokens.purpleSoft} strokeWidth="0.3" strokeDasharray="1 1" />
        <line x1="50" y1="50" x2="75" y2="78" stroke={tokens.purpleSoft} strokeWidth="0.3" strokeDasharray="1 1" />
      </svg>

      {/* Output cards */}
      {outputs.map((out) => (
        <div
          key={out.label}
          className="mockup-flow-block repurpose-card"
          style={{
            position: "absolute",
            ...out.style,
            width: out.w,
            height: out.h,
            borderRadius: 10,
            background: "rgba(var(--et-ink-rgb),0.04)",
            border: "1px solid rgba(var(--et-accent-rgb),0.32)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            backdropFilter: "blur(4px)",
            boxShadow: "0 8px 20px rgba(0,0,0,0.3)",
            zIndex: 1,
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              border: "1px solid rgba(var(--et-accent-rgb),0.4)",
              overflow: "hidden",
            }}
          >
            <img
              src={REUSE_THUMBS[out.label]}
              alt=""
              aria-hidden
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: tokens.text }}>{out.label}</div>
          <div style={{ fontSize: 9, color: tokens.textFaint }}>排队生成</div>
        </div>
      ))}
      <style>{`
        @media (max-width: 640px) {
          .repurpose-lines { display: none !important; }
          .repurpose-center { margin: 0 auto !important; }
          .repurpose-card { width: 100% !important; height: auto !important; min-height: 64px !important; margin-top: 8px !important; }
        }
        @media (max-width: 480px) {
          .repurpose-center { width: 72px !important; height: 72px !important; }
        }
      `}</style>
    </MockupFrame>
  );
}

// 7. Content Analysis — AI scoring of generated content
function ContentAnalysisMockup({ onCTA }: { onCTA: () => void }) {
  const scores = [
    { label: "画面质量", value: 96, color: "#7FE19B" },
    { label: "主体清晰度", value: 92, color: "#7FE19B" },
    { label: "卖点突出度", value: 88, color: tokens.purpleSoft },
    { label: "平台合规", value: 100, color: "#7FE19B" },
    { label: "色调匹配", value: 78, color: "#f59e0b" },
  ];
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <ChartIcon color={tokens.purpleSoft} />
          <span>AI 内容评分中</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 内容分析</div>
          <div>转化预测</div>
        </>
      }
      rightBadge="高质量素材"
    >
      {/* Left: product card */}
      <div
        className="mockup-flow-block content-product"
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          width: "30%",
          aspectRatio: "3 / 4",
          maxHeight: "62%",
          borderRadius: 12,
          background: "linear-gradient(180deg, rgba(245,222,233,0.96), rgba(217,196,210,0.92))",
          boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
          overflow: "hidden",
        }}
      >
        <img
          src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg"
          alt="AI 分析样品"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      </div>

      {/* Right: scores */}
      <div
        className="mockup-flow-block content-scores"
        style={{
          position: "absolute",
          top: "20%",
          right: "10%",
          width: "44%",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {scores.map((s) => (
          <div
            key={s.label}
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "rgba(var(--et-ink-rgb),0.04)",
              border: "1px solid rgba(var(--et-ink-rgb),0.06)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span className="content-score-label" style={{ fontSize: 11, color: tokens.textMuted, fontWeight: 500 }}>{s.label}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: s.color }}>{s.value}</span>
            </div>
            <div style={{ height: 3, borderRadius: 1.5, background: "rgba(var(--et-ink-rgb),0.08)" }}>
              <div style={{ width: `${s.value}%`, height: "100%", background: s.color, borderRadius: 1.5 }} />
            </div>
          </div>
        ))}
      </div>
      <style>{`
        @media (max-width: 640px) {
          .content-product { width: 50% !important; max-width: 180px !important; margin: 0 auto !important; }
          .content-scores { width: 100% !important; margin-top: 10px !important; gap: 8px !important; }
          .content-scores > div { padding: 9px 10px !important; }
        }
        @media (max-width: 480px) {
          .content-product { width: 60% !important; max-width: 160px !important; }
          .content-score-label { font-size: 10.5px !important; }
        }
      `}</style>
    </MockupFrame>
  );
}

// 8. Social Media Analysis — trending posts and topic radar
function SocialAnalysisMockup({ onCTA }: { onCTA: () => void }) {
  const trends = [
    { tag: "#夏日穿搭", growth: "+184%", platform: "小红书" },
    { tag: "#法式连衣裙", growth: "+92%", platform: "抖音" },
    { tag: "#OOTD", growth: "+67%", platform: "TikTok" },
    { tag: "#腰包神器", growth: "+45%", platform: "小红书" },
  ];
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <HeartIcon color={tokens.purpleSoft} />
          <span>热点追踪中</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 社媒洞察</div>
          <div>实时数据</div>
        </>
      }
      rightBadge="实时更新"
      rightBadgeColor={tokens.purpleSoft}
    >
      {/* Header strip */}
      <div
        className="mockup-flow-block social-header-strip"
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          right: "10%",
          padding: "10px 14px",
          borderRadius: 10,
          background: "rgba(var(--et-ink-rgb),0.04)",
          border: "1px solid rgba(var(--et-ink-rgb),0.06)",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: tokens.purpleSoft, fontWeight: 600 }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#7FE19B", boxShadow: "0 0 6px rgba(127,225,155,0.9)" }} />
          扫描中
        </div>
        {["小红书", "抖音", "TikTok", "微博"].map((p) => (
          <span key={p} className="social-header-pill" style={{ fontSize: 10.5, color: tokens.textMuted, padding: "2px 8px", borderRadius: 999, background: "rgba(var(--et-accent-rgb),0.10)", border: "1px solid rgba(var(--et-accent-rgb),0.22)" }}>
            {p}
          </span>
        ))}
        <div className="social-header-time" style={{ marginLeft: "auto", fontSize: 10.5, color: tokens.textFaint }}>更新于 12 秒前</div>
      </div>

      {/* Trend cards */}
      <div
        className="mockup-flow-block social-trends"
        style={{
          position: "absolute",
          top: "36%",
          left: "10%",
          right: "10%",
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 8,
        }}
      >
        {trends.map((t) => (
          <div
            key={t.tag}
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.10), rgba(var(--et-accent-rgb),0.04))",
              border: "1px solid rgba(var(--et-accent-rgb),0.22)",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: tokens.text }}>{t.tag}</span>
              <span style={{ fontSize: 10, fontWeight: 700, color: "#7FE19B" }}>{t.growth}</span>
            </div>
            <span style={{ fontSize: 9.5, color: tokens.textFaint }}>{t.platform} · 24h</span>
          </div>
        ))}
      </div>
      <style>{`
        @media (max-width: 640px) {
          .social-header-strip { width: auto !important; gap: 8px !important; padding: 8px 10px !important; flex-wrap: nowrap !important; overflow: hidden !important; }
          .social-header-pill:nth-of-type(n+3) { display: none !important; }
          .social-header-time { font-size: 9.5px !important; }
          .social-trends { width: auto !important; grid-template-columns: 1fr 1fr !important; gap: 8px !important; margin-top: 10px !important; }
        }
      `}</style>
    </MockupFrame>
  );
}

// 9. Data Management — asset library with tags
function DataMgmtMockup({ onCTA }: { onCTA: () => void }) {
  // Cursor-following steel sheen — position stored as % of the frame, default centered.
  const [glow, setGlow] = useState({ x: 50, y: 50 });
  const [glowActive, setGlowActive] = useState(false);
  const handleGlowMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setGlow({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    });
    if (!glowActive) setGlowActive(true);
  };
  const handleGlowLeave = () => {
    setGlow({ x: 50, y: 50 });
    setGlowActive(false);
  };
  const folders = ["全部资产", "AI 主图", "短视频", "种草卡片"];
  const tags = ["#夏季新品", "#高转化", "#小红书", "#TikTok"];
  // Real marketing assets filling the library grid (8 tiles).
  const assetImages = [
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/serum-1.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-studio-final.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-detail-garment.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/serum-2.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-studio-scene.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-shelf.jpg",
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/ginseng.jpg",
  ];
  return (
    <MockupFrame
      onCTA={onCTA}
      topLeft={
        <>
          <DatabaseIcon color={tokens.purpleSoft} />
          <span>智能资产库</span>
        </>
      }
      topRight={
        <>
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 资产管理</div>
          <div>AI 自动归档</div>
        </>
      }
      rightBadge="千级素材"
      rightBadgeColor={tokens.purpleSoft}
    >
      {/* Cursor-following steel sheen — single layer carries both the visual glow and the
          mouse capture. Sits below the frame CTA (a later sibling) so the button stays clickable. */}
      <div
        className="data-glow-overlay"
        aria-hidden
        onMouseMove={handleGlowMove}
        onMouseLeave={handleGlowLeave}
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 24,
          zIndex: 3,
          pointerEvents: "auto",
          background: `radial-gradient(380px circle at ${glow.x}% ${glow.y}%, rgba(var(--et-accent-rgb),0.18), transparent 60%), radial-gradient(560px circle at ${glow.x}% ${glow.y}%, rgba(120,145,180,0.12), transparent 65%)`,
          opacity: glowActive ? 1 : 0,
          transition: "opacity 0.4s ease, background 0.12s ease-out",
        }}
      />

      {/* Search bar */}
      <div
        className="mockup-flow-block data-search"
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          right: "10%",
          padding: "10px 14px",
          borderRadius: 10,
          background: "rgba(var(--et-ink-rgb),0.04)",
          border: "1px solid rgba(var(--et-ink-rgb),0.06)",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={tokens.purpleSoft} strokeWidth="2">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span style={{ fontSize: 11, color: tokens.textMuted }}>正在检索：夏季高转化主图…</span>
        <span className="data-search-count" style={{ marginLeft: "auto", fontSize: 9.5, color: tokens.textFaint }}>命中 1,284 张</span>
      </div>

      {/* Two-column layout */}
      <div
        className="mockup-flow-block data-cols"
        style={{
          position: "absolute",
          top: "34%",
          left: "10%",
          right: "10%",
          display: "grid",
          gridTemplateColumns: "32% 1fr",
          gap: 10,
        }}
      >
        {/* Folders + tags */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {folders.map((f, i) => (
            <div
              key={f}
              style={{
                padding: "7px 10px",
                borderRadius: 7,
                background: i === 0 ? "rgba(var(--et-accent-rgb),0.18)" : "rgba(var(--et-ink-rgb),0.03)",
                border: `1px solid ${i === 0 ? "rgba(var(--et-accent-rgb),0.32)" : "rgba(var(--et-ink-rgb),0.06)"}`,
                fontSize: 10.5,
                fontWeight: 600,
                color: i === 0 ? tokens.purpleSoft : tokens.textMuted,
                display: "flex",
                justifyContent: "space-between",
              }}
            >
              <span>{f}</span>
              <span style={{ fontSize: 9, color: tokens.textFaint }}>{[1284, 642, 318, 224][i]}</span>
            </div>
          ))}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
            {tags.map((t) => (
              <span
                key={t}
                style={{
                  padding: "3px 7px",
                  borderRadius: 999,
                  background: "rgba(var(--et-accent-rgb),0.10)",
                  border: "1px solid rgba(var(--et-accent-rgb),0.20)",
                  fontSize: 9,
                  color: tokens.purpleSoft,
                  fontWeight: 600,
                }}
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        {/* Asset grid — lifted above the sheen so tile hover stays interactive */}
        <div className="data-asset-grid" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, position: "relative", zIndex: 5 }}>
          {assetImages.map((src, i) => (
            <div
              key={i}
              className="data-asset-tile"
              style={{
                aspectRatio: "1 / 1",
                borderRadius: 6,
                backgroundImage: `linear-gradient(180deg, rgba(13,13,26,0) 55%, rgba(13,13,26,0.45) 100%), url(${src})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                border: "1px solid rgba(var(--et-ink-rgb),0.08)",
                position: "relative",
              }}
            >
              {i === 0 && (
                <div
                  style={{
                    position: "absolute",
                    top: 3,
                    right: 3,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "#7FE19B",
                    boxShadow: "0 0 5px rgba(127,225,155,0.9)",
                  }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <style>{`
        .data-asset-tile {
          transition: border-color 0.25s ease, box-shadow 0.25s ease, transform 0.25s ease;
        }
        .data-asset-tile:hover {
          border-color: rgba(var(--et-accent-rgb),0.55) !important;
          box-shadow: 0 0 0 1px rgba(var(--et-accent-rgb),0.35), 0 6px 16px rgba(0,0,0,0.4);
          transform: translateY(-1px);
        }
        @media (prefers-reduced-motion: reduce) {
          .data-glow-overlay { transition: none !important; }
          .data-asset-tile { transition: none !important; }
          .data-asset-tile:hover { transform: none !important; }
        }
        @media (max-width: 640px) {
          .data-search { width: auto !important; }
          .data-cols { width: auto !important; grid-template-columns: 1fr !important; gap: 10px !important; }
          .data-asset-grid { gap: 6px !important; }
        }
        @media (max-width: 480px) {
          .data-asset-grid { grid-template-columns: repeat(3, 1fr) !important; }
          .data-search-count { display: none !important; }
        }
      `}</style>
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
  const TOOL_THUMBS = [
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg",      // AI 抠图 — reuse hero camisole
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-upscale.jpg",      // 超清放大
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-inpaint.jpg",      // 局部重绘
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-outpaint.jpg",     // 智能延展
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-scene.jpg",        // 场景替换
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-shelf.jpg",    // 商品换色 — reuse color-rich camisole
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-translate.jpg",    // 图片翻译
    "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-unwatermark.jpg",  // 去水印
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
          <div style={{ color: tokens.purpleSoft, fontWeight: 600, letterSpacing: 1.5, marginBottom: 4 }}>AIVO · 工具集</div>
          <div>按需调用</div>
        </>
      }
      rightBadge="12 款工具"
      rightBadgeColor={tokens.purpleSoft}
    >
      <div
        className="toolkit-grid"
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
              background: "rgba(var(--et-ink-rgb),0.04)",
              border: "1px solid rgba(var(--et-ink-rgb),0.07)",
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
                width: 36,
                height: 36,
                borderRadius: 8,
                overflow: "hidden",
                border: "1px solid rgba(var(--et-accent-rgb),0.36)",
                position: "relative",
                zIndex: 1,
                boxShadow: "0 4px 10px rgba(0,0,0,0.4)",
              }}
            >
              <img
                src={TOOL_THUMBS[i]}
                alt=""
                aria-hidden
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: tokens.text, position: "relative", zIndex: 1 }}>{t.label}</div>
          </div>
        ))}
      </div>
      <style>{`
        @media (max-width: 640px) {
          .toolkit-grid {
            position: relative !important;
            top: auto !important;
            left: auto !important;
            right: auto !important;
            max-height: none !important;
            width: auto !important;
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 8px !important;
          }
          .toolkit-grid > div { aspect-ratio: 1.4 / 1 !important; padding: 8px !important; }
          .toolkit-grid > div > div:last-child { font-size: 11px !important; white-space: nowrap !important; }
        }
      `}</style>
    </MockupFrame>
  );
}
