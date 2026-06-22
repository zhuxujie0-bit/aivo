"use client";

import { motion } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp, themeStyles } from "./shared/SectionContainer";
import { SERVICES, COPY } from "./shared/data";
import { tokens } from "./shared/tokens";

const THEME = "light" as const;

export function ServicesGrid() {
  const t = themeStyles[THEME];
  return (
    <SectionContainer id="services" theme={THEME}>
      <SectionHeading
        theme={THEME}
        eyebrow={COPY.services.eyebrow}
        title={
          <>
            {COPY.services.title}
            <br />
            <span
              style={{
                background: "linear-gradient(120deg, #0a0a14, var(--et-accent))",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              {COPY.services.titleAccent}
            </span>
          </>
        }
        sub={COPY.services.sub}
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 24,
        }}
      >
        {SERVICES.map((s, i) => (
          <FadeUp key={s.title} delay={i * 0.08}>
            <ServiceCard
              number={s.number}
              title={s.title}
              blurb={s.blurb}
              bullets={s.bullets}
              fg={t.text}
              fgMuted={t.textMuted}
              fgSubtle={t.textSubtle}
              border={t.cardBorder}
            />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function ServiceCard({
  number,
  title,
  blurb,
  bullets,
  fg,
  fgMuted,
  fgSubtle,
  border,
}: {
  number: string;
  title: string;
  blurb: string;
  bullets: string[];
  fg: string;
  fgMuted: string;
  fgSubtle: string;
  border: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -4, borderColor: "rgba(var(--et-accent-rgb),0.36)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        padding: 32,
        borderRadius: 18,
        background: "#ffffff",
        border: `1px solid ${border}`,
        position: "relative",
        overflow: "hidden",
        height: "100%",
        boxShadow: "0 1px 2px rgba(10,10,20,0.04), 0 8px 24px rgba(10,10,20,0.04)",
      }}
    >
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: -40,
          right: -40,
          width: 160,
          height: 160,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(var(--et-accent-rgb),0.12) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />

      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: 2,
          color: tokens.purple,
          marginBottom: 12,
        }}
      >
        {number}
      </div>

      <h3
        style={{
          fontSize: 22,
          fontWeight: 600,
          color: fg,
          margin: 0,
          letterSpacing: "-0.03em",
        }}
      >
        {title}
      </h3>

      <p style={{ marginTop: 12, fontSize: 14.5, lineHeight: 1.7, color: fgMuted, marginBottom: 18 }}>{blurb}</p>

      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {bullets.map((b) => (
          <li
            key={b}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              fontSize: 13,
              color: fgSubtle,
              lineHeight: 1.6,
            }}
          >
            <span
              style={{
                marginTop: 7,
                flexShrink: 0,
                width: 4,
                height: 4,
                borderRadius: "50%",
                background: tokens.purple,
              }}
            />
            {b}
          </li>
        ))}
      </ul>
    </motion.div>
  );
}
