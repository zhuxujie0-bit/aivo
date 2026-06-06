"use client";

import { motion } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp } from "./shared/SectionContainer";
import { SERVICES } from "./shared/data";
import { tokens } from "./shared/tokens";

export function ServicesGrid() {
  return (
    <SectionContainer id="services">
      <SectionHeading
        eyebrow="Solutions"
        title={
          <>
            Five capabilities,
            <br />
            <span
              style={{
                background: "linear-gradient(120deg, #fff, #9B6BFF)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              one operating system
            </span>{" "}
            for AI.
          </>
        }
        sub="Composable building blocks for the modern enterprise. Deploy them individually or combined into a complete AI workforce."
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 18,
        }}
      >
        {SERVICES.map((s, i) => (
          <FadeUp key={s.title} delay={i * 0.08}>
            <ServiceCard title={s.title} blurb={s.blurb} bullets={s.bullets} index={i} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function ServiceCard({
  title,
  blurb,
  bullets,
  index,
}: {
  title: string;
  blurb: string;
  bullets: string[];
  index: number;
}) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        padding: 28,
        borderRadius: 18,
        background: "linear-gradient(180deg, rgba(26,26,46,0.7), rgba(18,18,36,0.7))",
        border: "1px solid rgba(255,255,255,0.06)",
        position: "relative",
        overflow: "hidden",
        height: "100%",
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
          background: "radial-gradient(circle, rgba(107,78,255,0.22) 0%, transparent 70%)",
          opacity: 0.7,
          pointerEvents: "none",
        }}
      />

      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: 2,
          color: tokens.purpleSoft,
          marginBottom: 12,
        }}
      >
        0{index + 1}
      </div>

      <h3
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: tokens.text,
          margin: 0,
          letterSpacing: "-0.01em",
        }}
      >
        {title}
      </h3>

      <p style={{ marginTop: 12, fontSize: 14.5, lineHeight: 1.6, color: tokens.textMuted, marginBottom: 18 }}>
        {blurb}
      </p>

      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {bullets.map((b) => (
          <li key={b} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: tokens.textSubtle, lineHeight: 1.55 }}>
            <span
              style={{
                marginTop: 7,
                flexShrink: 0,
                width: 4,
                height: 4,
                borderRadius: "50%",
                background: tokens.purpleSoft,
                boxShadow: `0 0 8px ${tokens.purpleGlow}`,
              }}
            />
            {b}
          </li>
        ))}
      </ul>
    </motion.div>
  );
}
