"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "framer-motion";
import { SectionContainer, FadeUp } from "./shared/SectionContainer";
import { CAPABILITIES, Capability } from "./shared/data";
import { tokens } from "./shared/tokens";
import { GlowCard, GLOW_GRADIENTS } from "./shared/GlowCard";
import { DatabaseIcon, ShieldIcon, BoltIcon, LayersIcon } from "./shared/icons";

const ICONS = {
  database: DatabaseIcon,
  shield: ShieldIcon,
  bolt: BoltIcon,
  layers: LayersIcon,
};

export function CapabilitiesGrid() {
  return (
    <SectionContainer id="why" theme="dark" style={{ background: tokens.bg }}>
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
            为什么是 SZYQ AI
          </div>
          <h2
            style={{
              fontSize: "clamp(38px, 5.4vw, 60px)",
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: "-0.02em",
              margin: 0,
              color: tokens.text,
            }}
          >
            四项硬指标，
            <span className="szyq-glow">撑得起爆款节奏</span>
          </h2>
        </div>
      </FadeUp>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 18,
        }}
      >
        {CAPABILITIES.map((c, i) => (
          <FadeUp key={c.label} delay={i * 0.08}>
            <CapabilityCard cap={c} gradient={GLOW_GRADIENTS[i % GLOW_GRADIENTS.length]} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function CapabilityCard({ cap, gradient }: { cap: Capability; gradient: string }) {
  const Icon = ICONS[cap.iconKey as keyof typeof ICONS];
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });

  return (
    <GlowCard
      ref={ref}
      gradient={gradient}
      radius={20}
      glowOpacity={0.36}
      glowBlur={44}
      cardBg="linear-gradient(180deg, #15151f, #0f0f18)"
      style={{ padding: 28 }}
    >
      <div
        style={{
          width: 50,
          height: 50,
          borderRadius: 12,
          background: "rgba(107,78,255,0.16)",
          border: "1px solid rgba(107,78,255,0.32)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 24,
          color: tokens.purpleSoft,
          boxShadow: `0 4px 12px ${tokens.purpleGlow}`,
        }}
      >
        <Icon color={tokens.purpleSoft} />
      </div>

      <div
        className="szyq-glow"
        style={{
          fontSize: "clamp(36px, 4.4vw, 52px)",
          fontWeight: 900,
          letterSpacing: "-0.04em",
          lineHeight: 1,
          marginBottom: 12,
        }}
      >
        {inView ? <Counter target={cap.numericTarget} suffix={cap.suffix} fallback={cap.value} /> : cap.value}
      </div>

      <div
        style={{
          fontSize: 14,
          fontWeight: 700,
          color: tokens.purpleSoft,
          marginBottom: 14,
        }}
      >
        {cap.label}
      </div>

      <div
        style={{
          fontSize: 13.5,
          color: tokens.textMuted,
          lineHeight: 1.7,
        }}
      >
        {cap.body}
      </div>
    </GlowCard>
  );
}

function Counter({ target, suffix, fallback }: { target?: number; suffix?: string; fallback: string }) {
  const [n, setN] = useState(0);

  useEffect(() => {
    if (typeof target !== "number") return;
    const startedAt = performance.now();
    const duration = 1200;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min((t - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(eased * target));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  if (typeof target !== "number") return <>{fallback}</>;
  return (
    <>
      {n}
      {suffix}
    </>
  );
}
