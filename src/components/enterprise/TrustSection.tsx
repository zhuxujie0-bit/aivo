"use client";

import { motion } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp, themeStyles } from "./shared/SectionContainer";
import { PLATFORMS, TESTIMONIALS, PlatformLogo, Testimonial, COPY } from "./shared/data";
import { tokens } from "./shared/tokens";

const THEME = "light" as const;

export function TrustSection() {
  const t = themeStyles[THEME];
  return (
    <SectionContainer id="trust" theme={THEME}>
      <SectionHeading
        theme={THEME}
        align="center"
        eyebrow={COPY.trust.eyebrowPlatforms}
        title={COPY.trust.titlePlatforms}
        sub={COPY.trust.subPlatforms}
      />

      <FadeUp delay={0.1}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
            gap: 12,
            maxWidth: 980,
            margin: "0 auto 88px",
          }}
        >
          {PLATFORMS.map((p) => (
            <PlatformTile key={p.name} platform={p} fg={t.text} fgMuted={t.textMuted} border={t.cardBorder} />
          ))}
        </div>
      </FadeUp>

      <FadeUp delay={0.2}>
        <div style={{ marginBottom: 32, textAlign: "center" }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 2,
              color: tokens.purple,
              marginBottom: 10,
            }}
          >
            {COPY.trust.eyebrowVoices}
          </div>
          <h3
            style={{
              fontSize: "clamp(24px, 3vw, 32px)",
              fontWeight: 800,
              color: t.text,
              margin: 0,
              letterSpacing: "-0.02em",
            }}
          >
            {COPY.trust.titleVoices}
          </h3>
        </div>
      </FadeUp>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 18,
        }}
      >
        {TESTIMONIALS.map((tm, i) => (
          <FadeUp key={tm.attribution} delay={i * 0.08}>
            <TestimonialCard testimonial={tm} fg={t.text} fgMuted={t.textMuted} fgSubtle={t.textSubtle} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function PlatformTile({
  platform,
  fgMuted,
  border,
}: {
  platform: PlatformLogo;
  fg: string;
  fgMuted: string;
  border: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -3, borderColor: "rgba(107,78,255,0.3)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        aspectRatio: "1.4 / 1",
        borderRadius: 14,
        background: "#ffffff",
        border: `1px solid ${border}`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 14,
        boxShadow: "0 1px 2px rgba(10,10,20,0.03)",
      }}
      title={platform.name}
    >
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 8,
          background: `${platform.brandColor}1f`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {platform.path ? (
          <svg width="22" height="22" viewBox="0 0 24 24" fill={platform.brandColor}>
            <path d={platform.path} />
          </svg>
        ) : (
          <span style={{ fontSize: 13, fontWeight: 700, color: platform.brandColor, letterSpacing: 0.5 }}>
            {platform.mark}
          </span>
        )}
      </div>
      <div style={{ fontSize: 12, fontWeight: 500, color: fgMuted, textAlign: "center" }}>{platform.name}</div>
    </motion.div>
  );
}

function TestimonialCard({
  testimonial,
  fg,
  fgMuted,
  fgSubtle,
}: {
  testimonial: Testimonial;
  fg: string;
  fgMuted: string;
  fgSubtle: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -3, borderColor: "rgba(107,78,255,0.28)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        padding: 28,
        borderRadius: 18,
        background: "#ffffff",
        border: "1px solid rgba(10,10,20,0.06)",
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 1px 2px rgba(10,10,20,0.03), 0 8px 24px rgba(10,10,20,0.04)",
      }}
    >
      <svg
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill={tokens.purple}
        opacity={0.32}
        style={{ marginBottom: 16 }}
        aria-hidden
      >
        <path d="M6 7h4v4H8c0 2 1 3 3 3v3c-3 0-5-2-5-5V7zm10 0h4v4h-2c0 2 1 3 3 3v3c-3 0-5-2-5-5V7z" />
      </svg>

      <p
        style={{
          fontSize: 15,
          lineHeight: 1.75,
          color: fg,
          fontWeight: 400,
          margin: 0,
          marginBottom: 20,
          flex: 1,
        }}
      >
        {testimonial.quote}
      </p>

      <div style={{ borderTop: "1px solid rgba(10,10,20,0.06)", paddingTop: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: fg }}>{testimonial.attribution}</div>
        <div style={{ fontSize: 12, color: fgSubtle, marginTop: 2 }}>来自真实卖家反馈</div>
      </div>
    </motion.div>
  );
}
