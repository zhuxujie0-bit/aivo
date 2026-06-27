"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SectionContainer, FadeUp } from "./shared/SectionContainer";
import { SHOWCASE_SECTIONS, ShowcaseSection } from "./shared/data";
import { tokens } from "./shared/tokens";
import { PrimaryCTA } from "./shared/CTAButton";

export function ProductShowcase({ onCTAClick }: { onCTAClick: () => void }) {
  return (
    <SectionContainer id="services" theme="dark" style={{ background: tokens.bg }}>
      <FadeUp>
        <div style={{ textAlign: "center", marginBottom: 112 }}>
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              letterSpacing: 3,
              textTransform: "uppercase",
              color: tokens.textSubtle,
              marginBottom: 18,
            }}
          >
            AIVO 能做什么
          </div>
          <h2
            style={{
              fontSize: "clamp(38px, 5.4vw, 60px)",
              fontWeight: 600,
              lineHeight: 1.1,
              letterSpacing: "-0.035em",
              margin: 0,
              color: tokens.text,
              maxWidth: 760,
              marginInline: "auto",
            }}
          >
            一套电商内容生产引擎，
            <span className="szyq-glow">三种工作方式</span>
          </h2>
        </div>
      </FadeUp>

      <div className="showcase-rows" style={{ display: "grid", gap: 120 }}>
        {SHOWCASE_SECTIONS.map((s) => (
          <ShowcaseRow key={s.id} section={s} onCTAClick={onCTAClick} />
        ))}
      </div>
    </SectionContainer>
  );
}

// Tab → mockup variant content per showcase section.
// Each (section, tab) combo specifies a label and what the mockup
// emphasizes (badge color, header, content tweak).
const TAB_VARIANTS: Record<string, Record<string, { headerLabel: string; statusText: string; accentColor: string; description: string }>> = {
  studio: {
    主图: { headerLabel: "主图模板", statusText: "高光主图 已就绪", accentColor: "#7FE19B", description: "突出商品主体，弱化背景，转化率最稳" },
    场景图: { headerLabel: "场景模板", statusText: "氛围场景 已就绪", accentColor: tokens.purpleSoft, description: "AI 自动加入环境元素，更有品牌质感" },
    白底图: { headerLabel: "白底模板", statusText: "电商白底 已就绪", accentColor: "#5FDFDF", description: "符合各大平台白底图规范，秒批上架" },
  },
  video: {
    短视频: { headerLabel: "短视频", statusText: "脚本 + 分镜 自动产出", accentColor: tokens.purpleSoft, description: "口播 + 卖点 + 行动召唤，一键三段式" },
    直播切片: { headerLabel: "直播切片", statusText: "卖点切片 持续生成", accentColor: "#7FE19B", description: "AI 实时识别爆款片段，自动切出可投流素材" },
    Veo3: { headerLabel: "Veo3 引擎", statusText: "Veo3 高画质 输出中", accentColor: "#5FDFDF", description: "Google Veo3 模型支持，电影级镜头语言" },
  },
  detail: {
    图文托管: { headerLabel: "图文托管", statusText: "图文方案 已交付", accentColor: tokens.purpleSoft, description: "拍摄 + 修图 + 详情页排版一站式托管" },
    视频托管: { headerLabel: "视频托管", statusText: "视频方案 制作中", accentColor: "#7FE19B", description: "脚本、拍摄、剪辑、投流配套，全部外包给我们" },
    种草配套: { headerLabel: "种草内容", statusText: "种草内容 投放中", accentColor: "#5FDFDF", description: "小红书、抖音种草矩阵 + KOC 内容批量生成" },
  },
};

function ShowcaseRow({ section, onCTAClick }: { section: ShowcaseSection; onCTAClick: () => void }) {
  const [activeTab, setActiveTab] = useState(section.activeTab);
  const variant = TAB_VARIANTS[section.id]?.[activeTab] ?? {
    headerLabel: activeTab,
    statusText: `${activeTab} 已就绪`,
    accentColor: tokens.purpleSoft,
    description: section.body,
  };
  const mockupLeft = section.mockupSide === "left";

  return (
    <FadeUp>
      <div
        className="showcase-row"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "clamp(28px, 6vw, 80px)",
          alignItems: "center",
        }}
      >
        <div style={{ order: mockupLeft ? 1 : 2 }}>
          {section.mockup === "studio" && <StudioMockup variant={variant} />}
          {section.mockup === "video" && <VideoMockup variant={variant} />}
          {section.mockup === "detail" && <DetailMockup variant={variant} />}
        </div>

        <div style={{ order: mockupLeft ? 2 : 1 }}>
          <div
            style={{
              fontSize: 22,
              fontWeight: 600,
              color: tokens.text,
              marginBottom: 16,
              letterSpacing: "-0.03em",
            }}
          >
            {section.eyebrow}
          </div>
          <div
            style={{
              width: 36,
              height: 2,
              background: tokens.purpleGradient,
              borderRadius: 2,
              marginBottom: 28,
            }}
          />

          {/* Sub-tabs (now clickable buttons) */}
          <div role="tablist" style={{ display: "flex", gap: 8, marginBottom: 36, flexWrap: "wrap" }}>
            {section.tabs.map((tab) => {
              const active = tab === activeTab;
              return (
                <button
                  key={tab}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab)}
                  style={{
                    padding: "10px 18px",
                    borderRadius: 999,
                    background: active ? tokens.purpleGradient : tokens.cardSubtle,
                    border: `1px solid ${active ? "transparent" : tokens.border}`,
                    color: active ? "#fff" : tokens.textMuted,
                    fontSize: 13.5,
                    fontWeight: active ? 600 : 500,
                    cursor: "pointer",
                    fontFamily: "inherit",
                    boxShadow: active ? `0 6px 18px ${tokens.purpleGlow}` : "none",
                    transition: "background 0.25s, color 0.25s, transform 0.15s, box-shadow 0.25s",
                  }}
                  onMouseEnter={(e) => {
                    if (!active) {
                      e.currentTarget.style.background = tokens.cardSubtle;
                      e.currentTarget.style.borderColor = tokens.borderHover;
                      e.currentTarget.style.color = tokens.text;
                    }
                    e.currentTarget.style.transform = "translateY(-1px)";
                  }}
                  onMouseLeave={(e) => {
                    if (!active) {
                      e.currentTarget.style.background = tokens.cardSubtle;
                      e.currentTarget.style.borderColor = tokens.border;
                      e.currentTarget.style.color = tokens.textMuted;
                    }
                    e.currentTarget.style.transform = "translateY(0)";
                  }}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <h3
            style={{
              fontSize: "clamp(28px, 3.4vw, 42px)",
              fontWeight: 600,
              lineHeight: 1.14,
              letterSpacing: "-0.035em",
              color: tokens.text,
              margin: "0 0 20px",
            }}
          >
            {section.title}
          </h3>

          {/* Animated body — picks up the active tab's description */}
          <AnimatePresence mode="wait">
            <motion.p
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.3, ease: tokens.easeOut }}
              style={{
                fontSize: 15.5,
                lineHeight: 1.75,
                color: tokens.textMuted,
                maxWidth: 460,
                margin: "0 0 32px",
              }}
            >
              {variant.description}
            </motion.p>
          </AnimatePresence>

          <PrimaryCTA onClick={onCTAClick}>{section.ctaLabel}</PrimaryCTA>
        </div>
      </div>

      <style>{`
        @media (max-width: 880px) {
          .showcase-row { grid-template-columns: 1fr !important; gap: 32px !important; }
          .showcase-row > div:first-child { order: 1 !important; }
          .showcase-row > div:last-child { order: 2 !important; }
        }
        @media (max-width: 640px) {
          .showcase-row > div:last-child > div:first-child { font-size: 18px !important; }
          .showcase-rows { gap: 72px !important; }
        }
      `}</style>
    </FadeUp>
  );
}

type Variant = { headerLabel: string; statusText: string; accentColor: string; description: string };

function VariantBadge({ variant }: { variant: Variant }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={variant.statusText}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.3, ease: tokens.easeOut }}
        style={{
          position: "absolute",
          top: 14,
          right: 14,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 10px",
          borderRadius: 999,
          // Theme-reactive chip (was hardcoded rgba(255,255,255,.86) → unreadable
          // white-on-dark under the dark brand theme). --et-surface flips dark, and
          // tokens.text (--et-text) flips to light ink, so it stays legible either way.
          background: tokens.card,
          border: `1px solid ${tokens.border}`,
          color: tokens.text,
          fontSize: 10.5,
          fontWeight: 600,
          backdropFilter: "blur(8px)",
          zIndex: 4,
          boxShadow: "0 8px 22px -12px rgba(38,49,107,0.28)",
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: variant.accentColor,
            boxShadow: `0 0 6px ${variant.accentColor}b3`,
          }}
        />
        {variant.statusText}
      </motion.div>
    </AnimatePresence>
  );
}

function StudioMockup({ variant }: { variant: Variant }) {
  // Each variant tweaks the dual-frame palette
  const isMain = variant.headerLabel === "主图模板";
  const isScene = variant.headerLabel === "场景模板";

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.3, ease: tokens.easeOut }}
      style={{
        position: "relative",
        aspectRatio: "4 / 3",
        borderRadius: 18,
        background: tokens.card,
        overflow: "hidden",
        boxShadow: "0 24px 64px -28px rgba(38,49,107,0.28)",
        border: `1px solid ${tokens.border}`,
      }}
    >
      {/* Browser chrome */}
      <div
        style={{
          height: 36,
          background: "rgba(var(--et-ink-rgb),0.04)",
          borderBottom: "1px solid rgba(var(--et-ink-rgb),0.06)",
          display: "flex",
          alignItems: "center",
          padding: "0 14px",
          gap: 8,
        }}
      >
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <div key={c} style={{ width: 11, height: 11, borderRadius: "50%", background: c }} />
        ))}
        <div
          style={{
            marginLeft: 18,
            padding: "4px 16px",
            borderRadius: 6,
            background: "rgba(var(--et-ink-rgb),0.06)",
            color: "rgba(var(--et-ink-rgb),0.55)",
            fontSize: 11,
            fontFamily: "ui-monospace, monospace",
          }}
        >
          studio.szyqai.com
        </div>
      </div>

      <VariantBadge variant={variant} />

      {/* Body */}
      <div style={{ display: "flex", height: "calc(100% - 36px)" }}>
        <div
          style={{
            width: 56,
            background: "rgba(0,0,0,0.18)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "16px 0",
            gap: 12,
            borderRight: "1px solid rgba(var(--et-ink-rgb),0.04)",
          }}
        >
          {[true, false, false, false].map((active, i) => (
            <div
              key={i}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: active ? tokens.purpleGradient : "rgba(var(--et-ink-rgb),0.04)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: active ? "0 4px 12px rgba(var(--et-accent-rgb),0.4)" : "none",
              }}
            >
              <div style={{ width: 14, height: 14, borderRadius: 3, background: active ? "#fff" : "rgba(var(--et-ink-rgb),0.32)" }} />
            </div>
          ))}
        </div>

        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 6,
            padding: 16,
          }}
        >
          {/* Left frame */}
          <AnimatePresence mode="wait">
            <motion.div
              key={`L-${variant.headerLabel}`}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.3, ease: tokens.easeOut }}
              style={{
                position: "relative",
                borderRadius: 8,
                background: isMain
                  ? "linear-gradient(180deg, #2b3b4d 0%, #1d2735 50%, #0e1620 100%)"
                  : isScene
                  ? "linear-gradient(180deg, #36262e 0%, #28192a 50%, #0e0816 100%)"
                  : "linear-gradient(180deg, #f3f3f5 0%, #e6e6ee 50%, #cccce0 100%)",
                overflow: "hidden",
                padding: 10,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 10,
                  left: 10,
                  padding: "4px 8px",
                  borderRadius: 6,
                  background: isMain ? "rgba(0,0,0,0.5)" : isScene ? "rgba(0,0,0,0.4)" : "rgba(var(--et-ink-rgb),0.78)",
                  fontSize: 9.5,
                  color: isMain || isScene ? tokens.purpleSoft : "#1a1a2e",
                  fontWeight: 600,
                  letterSpacing: 0.5,
                  border: `1px solid ${tokens.purple}`,
                }}
              >
                ✦ {variant.headerLabel}
              </div>
              <img
                src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-studio-raw.jpg"
                alt="原始素材"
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
                style={{
                  position: "absolute",
                  bottom: 8,
                  left: 0,
                  right: 0,
                  textAlign: "center",
                  fontSize: 10,
                  color: isMain ? "rgba(var(--et-ink-rgb),0.7)" : isScene ? "rgba(var(--et-ink-rgb),0.78)" : "#1a1a2e",
                  fontWeight: 600,
                }}
              >
                {isMain ? "环境光 重塑" : isScene ? "氛围 调色" : "白底 清晰"}
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Right frame */}
          <AnimatePresence mode="wait">
            <motion.div
              key={`R-${variant.headerLabel}`}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.3, delay: 0.05, ease: tokens.easeOut }}
              style={{
                position: "relative",
                borderRadius: 8,
                background: isMain
                  ? "linear-gradient(180deg, #534353 0%, #382b3a 60%, #1c1421 100%)"
                  : isScene
                  ? "linear-gradient(180deg, #3a2e57 0%, #281b46 60%, #100b22 100%)"
                  : "linear-gradient(180deg, #fff 0%, #f0f0f5 60%, #e0e0eb 100%)",
                overflow: "hidden",
                padding: 10,
              }}
            >
              <img
                src={
                  isScene
                    ? "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-studio-scene.jpg"
                    : "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-studio-final.jpg"
                }
                alt="AI 生成主图"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: 8,
                  left: 0,
                  right: 0,
                  textAlign: "center",
                  fontSize: 10,
                  color: isMain ? "rgba(var(--et-ink-rgb),0.85)" : isScene ? "rgba(var(--et-ink-rgb),0.88)" : "#1a1a2e",
                  fontWeight: 600,
                }}
              >
                卖点 高光
              </div>
              <div
                style={{
                  position: "absolute",
                  top: 10,
                  right: 10,
                  padding: "3px 8px",
                  borderRadius: 6,
                  background: "rgba(var(--et-accent-rgb),0.85)",
                  fontSize: 9.5,
                  color: "#fff",
                  fontWeight: 600,
                }}
              >
                98% Match
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}

function VideoMockup({ variant }: { variant: Variant }) {
  const isLive = variant.headerLabel === "直播切片";
  const isVeo3 = variant.headerLabel === "Veo3 引擎";

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.3, ease: tokens.easeOut }}
      style={{
        position: "relative",
        aspectRatio: "4 / 3",
        borderRadius: 18,
        background: tokens.card,
        padding: 18,
        boxShadow: "0 24px 64px -28px rgba(38,49,107,0.28)",
        border: `1px solid ${tokens.border}`,
        overflow: "hidden",
      }}
    >
      <VariantBadge variant={variant} />

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: tokens.text, letterSpacing: 0.4 }}>
          {isVeo3 ? "Veo3 工作台" : isLive ? "直播切片" : "AIVO Cut"}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 12, height: "calc(100% - 28px)" }}>
        <div
          style={{
            position: "relative",
            borderRadius: 10,
            background: isVeo3
              ? "linear-gradient(135deg, #2d1454, #0a0413)"
              : isLive
              ? "linear-gradient(180deg, #1a3a52, #06121d)"
              : "linear-gradient(180deg, #14202a, #0a121a)",
            padding: 10,
            overflow: "hidden",
          }}
        >
          <img
            src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-video-preview.jpg"
            alt=""
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.55,
              pointerEvents: "none",
            }}
          />
          {(isLive || !isVeo3) && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "3px 9px",
                borderRadius: 6,
                background: "rgba(220,38,38,0.18)",
                border: "1px solid rgba(220,38,38,0.4)",
                color: "#ff6c6c",
                fontSize: 9.5,
                fontWeight: 700,
                letterSpacing: 0.5,
              }}
            >
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#ff4444" }} />
              {isLive ? "LIVE 抓取中" : "LIVE"}
            </div>
          )}
          {isVeo3 && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "3px 9px",
                borderRadius: 6,
                background: "rgba(95,223,223,0.18)",
                border: "1px solid rgba(95,223,223,0.4)",
                color: "#5FDFDF",
                fontSize: 9.5,
                fontWeight: 700,
                letterSpacing: 0.5,
              }}
            >
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#5FDFDF" }} />
              Veo3 渲染
            </div>
          )}
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: "rgba(var(--et-accent-rgb),0.85)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: `0 6px 18px ${tokens.purpleGlow}`,
            }}
          >
            <svg width="14" height="14" fill="#fff" viewBox="0 0 24 24">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          </div>
          <div style={{ position: "absolute", bottom: 10, left: 10, right: 10, display: "flex", gap: 3, alignItems: "flex-end" }}>
            {[6, 11, 8, 14, 18, 12, 16, 10, 6, 4].map((h, i) => (
              <div key={i} style={{ flex: 1, height: h, background: i === 4 ? tokens.purple : "rgba(var(--et-ink-rgb),0.18)", borderRadius: 1 }} />
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateRows: "1fr 1fr 1fr", gap: 8 }}>
          {[
            { label: isVeo3 ? "镜头 01" : isLive ? "卖点切片" : "卖点切片", state: "已生成", color: "#7FE19B" },
            { label: isVeo3 ? "镜头 02" : "产品展示", state: "生成中…", color: tokens.purpleSoft },
            { label: isVeo3 ? "镜头 03" : "穿搭讲解", state: "生成中…", color: tokens.purpleSoft },
          ].map((c) => (
            <div
              key={c.label}
              style={{
                position: "relative",
                borderRadius: 8,
                background: "rgba(var(--et-ink-rgb),0.04)",
                border: "1px solid rgba(var(--et-ink-rgb),0.05)",
                padding: "8px 10px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, color: tokens.text }}>{c.label}</div>
              <div style={{ fontSize: 9.5, color: c.color, fontWeight: 600 }}>{c.state}</div>
              <div
                style={{
                  position: "absolute",
                  bottom: 6,
                  left: 10,
                  right: 10,
                  height: 2,
                  background: "rgba(var(--et-ink-rgb),0.08)",
                  borderRadius: 1,
                }}
              >
                <div
                  style={{
                    width: c.state === "已生成" ? "100%" : "62%",
                    height: "100%",
                    background: c.color,
                    borderRadius: 1,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

function DetailMockup({ variant }: { variant: Variant }) {
  const isVideo = variant.headerLabel === "视频托管";
  const isSeed = variant.headerLabel === "种草内容";

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.3, ease: tokens.easeOut }}
      style={{
        position: "relative",
        aspectRatio: "4 / 3",
        borderRadius: 18,
        background: tokens.card,
        padding: 22,
        boxShadow: "0 24px 64px -28px rgba(38,49,107,0.3)",
        border: `1px solid ${tokens.border}`,
        overflow: "hidden",
      }}
    >
      <VariantBadge variant={variant} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, height: "100%" }}>
        <div
          style={{
            position: "relative",
            borderRadius: 14,
            background: "rgba(var(--et-ink-rgb),0.04)",
            border: "1px solid rgba(var(--et-ink-rgb),0.06)",
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 10px",
              borderRadius: 6,
              background: "rgba(var(--et-accent-rgb),0.18)",
              border: "1px solid rgba(var(--et-accent-rgb),0.32)",
              color: tokens.purpleSoft,
              fontSize: 10.5,
              fontWeight: 600,
              alignSelf: "flex-start",
            }}
          >
            ✦ {isVideo ? "视频拍摄" : isSeed ? "KOC 笔记" : "商品拍摄"}
          </div>
          <div
            style={{
              flex: 1,
              borderRadius: 8,
              background: isSeed
                ? "linear-gradient(180deg, #2a2c4a, #161628)"
                : "linear-gradient(180deg, #2b1d2c, #1a1422)",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {isVideo ? (
              <>
                <img
                  src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-host-video-shoot.jpg"
                  alt=""
                  aria-hidden
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    opacity: 0.78,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "linear-gradient(180deg, rgba(13,13,26,0.10) 0%, rgba(13,13,26,0.55) 100%)",
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%,-50%)",
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    background: tokens.purpleGradient,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: `0 6px 18px ${tokens.purpleGlow}`,
                    zIndex: 2,
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                </div>
              </>
            ) : isSeed ? (
              <div style={{ position: "absolute", inset: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      borderRadius: 4,
                      background: i === 0 ? tokens.purpleGradient : "rgba(var(--et-accent-rgb),0.18)",
                      overflow: "hidden",
                      position: "relative",
                    }}
                  >
                    {i > 0 && (
                      <img
                        src={`https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-host-note-${i}.jpg`}
                        alt=""
                        aria-hidden
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          opacity: 0.92,
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <img
                src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-detail-garment.jpg"
                alt="商品拍摄样品"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
            )}
            <div
              style={{
                position: "absolute",
                bottom: 6,
                left: 6,
                padding: "2px 6px",
                borderRadius: 4,
                background: "rgba(var(--et-ink-rgb),0.10)",
                color: "#fff",
                fontSize: 9,
                fontWeight: 600,
              }}
            >
              {isVideo ? "REC" : isSeed ? "笔记" : "原图"}
            </div>
          </div>
        </div>

        <div
          style={{
            position: "relative",
            borderRadius: 14,
            background: "rgba(var(--et-ink-rgb),0.04)",
            border: "1px solid rgba(var(--et-ink-rgb),0.06)",
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: 5,
                background: tokens.purpleGradient,
                overflow: "hidden",
                position: "relative",
              }}
            >
              {(isVideo || isSeed) && (
                <img
                  src={isVideo ? "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-reuse-video.jpg" : "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-reuse-note.jpg"}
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
              )}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: tokens.text }}>
              {isVideo ? "视频剪辑" : isSeed ? "笔记矩阵" : "详情页排版"}
            </div>
          </div>
          <div style={{ height: 5, borderRadius: 3, background: tokens.purpleGradient, width: "70%" }} />
          <div style={{ height: 5, borderRadius: 3, background: "rgba(var(--et-accent-rgb),0.42)", width: "55%" }} />
          <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
            {(isVideo
              ? ["AI 剪辑", "字幕生成"]
              : isSeed
              ? ["话题挂载", "KOC 配套"]
              : ["自动排版", "卖点提炼"]
            ).map((t) => (
              <span
                key={t}
                style={{
                  padding: "4px 9px",
                  borderRadius: 999,
                  background: "rgba(var(--et-accent-rgb),0.18)",
                  color: tokens.purpleSoft,
                  fontSize: 9,
                  fontWeight: 600,
                  border: "1px solid rgba(var(--et-accent-rgb),0.32)",
                }}
              >
                {t}
              </span>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "5px 8px",
              borderRadius: 999,
              background: "rgba(var(--et-ink-rgb),0.06)",
            }}
          >
            <div style={{ fontSize: 8.5, color: "rgba(var(--et-ink-rgb),0.5)", fontWeight: 700, letterSpacing: 0.5 }}>
              {isVideo ? "投流" : isSeed ? "种草" : "上线"}
            </div>
            {["var(--et-accent)", "var(--et-accent-soft)", "#5FDFDF"].map((c) => (
              <div key={c} style={{ width: 12, height: 12, borderRadius: "50%", background: c, boxShadow: `0 0 6px ${c}66` }} />
            ))}
            <svg width="11" height="11" viewBox="0 0 24 24" fill={tokens.purpleSoft} aria-hidden>
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
