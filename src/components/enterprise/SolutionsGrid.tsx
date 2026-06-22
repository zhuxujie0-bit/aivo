"use client";

import { useState } from "react";
import { GlowCard, GLOW_GRADIENTS } from "./shared/GlowCard";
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
  // First card active by default so the selectable-stripe affordance is discoverable.
  const [active, setActive] = useState<number | null>(0);
  return (
    <SectionContainer id="solutions" theme="dark" style={{ background: tokens.bgDeeper }}>
      <FadeUp>
        <div style={{ textAlign: "center", marginBottom: 88 }}>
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
            适合每一种规模
          </div>
          <h2
            style={{
              fontSize: "clamp(38px, 5.4vw, 60px)",
              fontWeight: 600,
              lineHeight: 1.1,
              letterSpacing: "-0.035em",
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
            根据你的销售场景、平台与团队规模，AIVO 自动给出适配你的工具组合。
          </p>
        </div>
      </FadeUp>

      <div
        className="solutions-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 28,
        }}
      >
        {SOLUTIONS.map((card, i) => (
          <FadeUp key={card.number} delay={i * 0.06}>
            <SolutionTile
              card={card}
              gradient={GLOW_GRADIENTS[i % GLOW_GRADIENTS.length]}
              active={active === i}
              onSelect={() => setActive(i)}
            />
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

function SolutionTile({
  card,
  gradient,
  active,
  onSelect,
}: {
  card: SolutionCard;
  gradient: string;
  active: boolean;
  onSelect: () => void;
}) {
  const Icon = ICONS[card.iconKey as keyof typeof ICONS];
  return (
    <GlowCard
      gradient={gradient}
      radius={22}
      glowOpacity={active ? 0.6 : 0.4}
      glowBlur={48}
      hoverLift={-6}
      cardBg={tokens.card}
      style={{
        display: "flex",
        flexDirection: "column",
        cursor: "pointer",
        boxShadow: active
          ? "0 18px 40px rgba(var(--et-accent-rgb),0.28), 0 16px 40px -24px rgba(38,49,107,0.28)"
          : "0 16px 40px -24px rgba(38,49,107,0.28)",
        border: active ? "1.5px solid rgba(var(--et-accent-rgb),0.55)" : undefined,
        transition: "box-shadow 0.32s cubic-bezier(0.22,1,0.36,1), border-color 0.32s cubic-bezier(0.22,1,0.36,1)",
      }}
      onClick={onSelect}
    >
      {card.image && (
        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "16 / 9",
            overflow: "hidden",
            background: tokens.bg,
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
                "linear-gradient(180deg, rgba(20,21,26,0) 45%, rgba(20,21,26,0.2) 80%, rgba(20,21,26,0.35) 100%)",
              pointerEvents: "none",
            }}
          />
        </div>
      )}
      <div
        style={{
          padding: 36,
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
          top: 28,
          right: 36,
          fontSize: 13,
          fontWeight: 600,
          color: tokens.textSubtle,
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
          fontWeight: 600,
          color: active ? tokens.purple : tokens.text,
          margin: "0 0 14px",
          letterSpacing: "-0.03em",
          transition: "color 0.32s cubic-bezier(0.22,1,0.36,1)",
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
          borderTop: `1px solid ${tokens.border}`,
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
                background: "rgba(var(--et-accent-rgb),0.10)",
                border: "1px solid rgba(var(--et-accent-rgb),0.22)",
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

      {/* Active selection stripe — glowing blue-purple bar across the card's bottom edge */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 4,
          background: tokens.purpleGradient,
          boxShadow: "0 0 16px rgba(var(--et-accent-rgb),0.6)",
          borderRadius: "4px 4px 0 0",
          transformOrigin: "center",
          transform: active ? "scaleX(1)" : "scaleX(0)",
          opacity: active ? 1 : 0,
          transition: "transform 0.4s cubic-bezier(0.22,1,0.36,1), opacity 0.3s ease",
          pointerEvents: "none",
          zIndex: 2,
        }}
      />
    </GlowCard>
  );
}
