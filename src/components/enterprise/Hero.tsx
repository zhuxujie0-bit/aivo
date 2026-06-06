"use client";

import { motion } from "framer-motion";
import { tokens } from "./shared/tokens";
import { COPY } from "./shared/data";
import { PrimaryCTA, SecondaryCTA } from "./shared/CTAButton";

export function Hero({ onPrimaryCTA, onSecondaryCTA }: { onPrimaryCTA: () => void; onSecondaryCTA: () => void }) {
  return (
    <section
      id="hero"
      style={{
        position: "relative",
        background: tokens.bg,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "clamp(120px, 14vh, 180px) 24px 96px",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 40%, #000 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 40%, #000 30%, transparent 75%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: "8%",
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

      <div style={{ position: "relative", maxWidth: 1100, textAlign: "center", width: "100%" }}>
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
            marginBottom: 36,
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

        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: 0.2, ease: tokens.easeOut }}
          style={{
            fontSize: "clamp(40px, 6.2vw, 76px)",
            fontWeight: 800,
            lineHeight: 1.08,
            letterSpacing: "-0.025em",
            margin: 0,
            color: tokens.text,
            maxWidth: 980,
            marginInline: "auto",
          }}
        >
          {COPY.hero.headlinePrefix}
          <br />
          <span
            style={{
              background: "linear-gradient(120deg, #ffffff 0%, #b8a4ff 50%, #6B4EFF 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            {COPY.hero.headlineGradient}
          </span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.4, ease: tokens.easeOut }}
          style={{
            marginTop: 28,
            fontSize: "clamp(15px, 1.4vw, 18px)",
            lineHeight: 1.75,
            color: tokens.textMuted,
            maxWidth: 720,
            marginInline: "auto",
          }}
        >
          {COPY.hero.sub}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.55, ease: tokens.easeOut }}
          style={{
            marginTop: 40,
            display: "flex",
            gap: 14,
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <PrimaryCTA onClick={onPrimaryCTA}>{COPY.hero.primaryCTA}</PrimaryCTA>
          <SecondaryCTA onClick={onSecondaryCTA}>{COPY.hero.secondaryCTA}</SecondaryCTA>
        </motion.div>

        <div
          style={{
            marginTop: 72,
            position: "relative",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 20,
            maxWidth: 980,
            marginInline: "auto",
          }}
        >
          <FloatingCreationCard />
          <FloatingCampaignCard />
        </div>
      </div>
    </section>
  );
}

function FloatingCreationCard() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, delay: 0.85, ease: tokens.easeOut }}
      style={{
        background: "linear-gradient(180deg, rgba(26,26,46,0.95), rgba(20,20,40,0.85))",
        border: "1px solid rgba(107,78,255,0.22)",
        borderRadius: 18,
        padding: 22,
        textAlign: "left",
        boxShadow: "0 24px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(107,78,255,0.06) inset",
        backdropFilter: "blur(12px)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: "rgba(107,78,255,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill={tokens.purpleSoft}>
            <path d="M12 2l2.39 4.85L20 8l-4 3.9.94 5.5L12 14.77l-4.94 2.6L8 11.9 4 8l5.61-1.15L12 2z" />
          </svg>
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: tokens.text }}>AI 智能商拍</div>
          <div style={{ fontSize: 11, color: tokens.textFaint }}>新品 · 主图生成中</div>
        </div>
        <div
          style={{
            marginLeft: "auto",
            padding: "3px 8px",
            borderRadius: 999,
            background: "rgba(107,78,255,0.18)",
            border: "1px solid rgba(107,78,255,0.32)",
            color: tokens.purpleSoft,
            fontSize: 10,
            fontWeight: 600,
            letterSpacing: 0.4,
          }}
        >
          运行中
        </div>
      </div>

      {[
        { label: "主图 · 白底图", state: "已完成", color: "#7FE19B" },
        { label: "主图 · 场景图", state: "生成中", color: tokens.purpleSoft },
        { label: "详情页 · 长图", state: "排队", color: tokens.textFaint },
      ].map((row, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 0",
            borderTop: i === 0 ? "none" : "1px solid rgba(255,255,255,0.05)",
          }}
        >
          <span style={{ fontSize: 12.5, color: tokens.textMuted }}>{row.label}</span>
          <span style={{ fontSize: 11, color: row.color, fontWeight: 600 }}>{row.state}</span>
        </div>
      ))}
    </motion.div>
  );
}

function FloatingCampaignCard() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, delay: 1.0, ease: tokens.easeOut }}
      style={{
        background: "linear-gradient(180deg, rgba(26,26,46,0.95), rgba(20,20,40,0.85))",
        border: "1px solid rgba(107,78,255,0.22)",
        borderRadius: 18,
        padding: 22,
        textAlign: "left",
        boxShadow: "0 24px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(107,78,255,0.06) inset",
        backdropFilter: "blur(12px)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          borderRadius: 10,
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.06)",
          marginBottom: 16,
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={tokens.textSubtle} strokeWidth="2">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span style={{ fontSize: 12.5, color: tokens.text }}>夏季新品 · 多平台版本</span>
      </div>

      <div style={{ fontSize: 11, color: tokens.purpleSoft, fontWeight: 600, marginBottom: 10, letterSpacing: 0.4 }}>
        已生成 · 3 个版本
      </div>
      <div style={{ fontSize: 12.5, color: tokens.textMuted, lineHeight: 1.6, marginBottom: 14 }}>
        小红书 · 种草笔记 + 主图 ｜ 淘宝 · 长详情页 ｜ TikTok Shop · 多语言短视频脚本
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {["小红书", "淘宝", "TikTok Shop"].map((src) => (
          <span
            key={src}
            style={{
              padding: "4px 9px",
              borderRadius: 999,
              background: "rgba(107,78,255,0.10)",
              border: "1px solid rgba(107,78,255,0.22)",
              color: tokens.purpleSoft,
              fontSize: 10.5,
              fontWeight: 500,
            }}
          >
            {src}
          </span>
        ))}
      </div>
    </motion.div>
  );
}
