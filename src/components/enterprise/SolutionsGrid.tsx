"use client";

import { motion } from "framer-motion";
import { SectionContainer, FadeUp } from "./shared/SectionContainer";
import { SOLUTIONS, SolutionCard } from "./shared/data";
import { tokens } from "./shared/tokens";
import { ShopIcon, VideoIcon, GlobeIcon, SparkleIcon, ShieldIcon, BoltIcon } from "./shared/icons";

const ICONS = {
  shop: ShopIcon,
  video: VideoIcon,
  globe: GlobeIcon,
  sparkle: SparkleIcon,
  shield: ShieldIcon,
  bolt: BoltIcon,
};

export function SolutionsGrid() {
  return (
    <SectionContainer id="solutions" theme="dark" style={{ background: tokens.bgDeeper }}>
      <FadeUp>
        <div style={{ textAlign: "center", marginBottom: 72 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: 3,
              color: tokens.purpleSoft,
              marginBottom: 14,
            }}
          >
            适合每一种规模
          </div>
          <h2
            style={{
              fontSize: "clamp(38px, 5.4vw, 60px)",
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: "-0.02em",
              margin: "0 0 18px",
              color: tokens.text,
            }}
          >
            AI <span className="szyq-glow">驱动企业数字化转型</span>
          </h2>
          <p
            style={{
              fontSize: "clamp(15px, 1.4vw, 18px)",
              color: tokens.textMuted,
              margin: "0 auto",
              maxWidth: 680,
              lineHeight: 1.7,
            }}
          >
            根据你的销售场景、平台与团队规模，SZYQ AI 自动给出适配你的工具组合。
          </p>
        </div>
      </FadeUp>

      <div
        className="solutions-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 22,
        }}
      >
        {SOLUTIONS.map((card, i) => (
          <FadeUp key={card.number} delay={i * 0.06}>
            <SolutionTile card={card} />
          </FadeUp>
        ))}
      </div>

      <style>{`
        @media (max-width: 880px) {
          .solutions-grid { grid-template-columns: 1fr 1fr !important; }
        }
        @media (max-width: 600px) {
          .solutions-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </SectionContainer>
  );
}

function SolutionTile({ card }: { card: SolutionCard }) {
  const Icon = ICONS[card.iconKey as keyof typeof ICONS];
  return (
    <motion.article
      whileHover={{ y: -6, borderColor: "rgba(107,78,255,0.4)" }}
      transition={{ duration: 0.3, ease: tokens.easeOut }}
      style={{
        position: "relative",
        borderRadius: 22,
        background: "linear-gradient(180deg, rgba(26,26,46,0.85), rgba(16,16,30,0.85))",
        border: "1px solid rgba(255,255,255,0.07)",
        padding: 0,
        boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {card.image && (
        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "16 / 9",
            overflow: "hidden",
            background: "#0d0d1a",
          }}
        >
          <img
            src={card.image}
            alt=""
            aria-hidden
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
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(13,13,26,0) 40%, rgba(13,13,26,0.6) 80%, rgba(13,13,26,0.95) 100%)",
              pointerEvents: "none",
            }}
          />
        </div>
      )}
      <div
        style={{
          padding: 32,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          position: "relative",
        }}
      >
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: -40,
          right: -40,
          width: 180,
          height: 180,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${card.iconColor}33 0%, transparent 70%)`,
          pointerEvents: "none",
        }}
      />

      <div
        aria-hidden
        style={{
          position: "absolute",
          top: 24,
          right: 32,
          fontSize: 13,
          fontWeight: 600,
          color: "rgba(255,255,255,0.32)",
          letterSpacing: 1,
        }}
      >
        {card.number}
      </div>

      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 14,
          background: card.iconBg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 28,
          boxShadow: `0 8px 24px ${card.iconColor}33`,
          border: `1px solid ${card.iconColor}33`,
        }}
      >
        <Icon color={card.iconColor} />
      </div>

      <h3
        style={{
          fontSize: 22,
          fontWeight: 800,
          color: tokens.text,
          margin: "0 0 14px",
          letterSpacing: "-0.01em",
        }}
      >
        {card.title}
      </h3>
      <p
        style={{
          fontSize: 14.5,
          lineHeight: 1.75,
          color: tokens.textMuted,
          margin: 0,
          marginBottom: 28,
          flex: 1,
        }}
      >
        {card.body}
      </p>

      <div
        style={{
          borderTop: "1px solid rgba(255,255,255,0.06)",
          paddingTop: 18,
        }}
      >
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: tokens.textSubtle,
            letterSpacing: 1.5,
            marginBottom: 12,
          }}
        >
          适用工具
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {card.toolset.map((t) => (
            <span
              key={t}
              style={{
                padding: "6px 12px",
                borderRadius: 999,
                background: "rgba(107,78,255,0.10)",
                border: "1px solid rgba(107,78,255,0.22)",
                fontSize: 12.5,
                fontWeight: 500,
                color: tokens.purpleSoft,
              }}
            >
              {t}
            </span>
          ))}
        </div>
      </div>
      </div>
    </motion.article>
  );
}
