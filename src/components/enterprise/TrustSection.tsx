"use client";

import { motion } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp } from "./shared/SectionContainer";
import { PLATFORMS, TESTIMONIALS, PlatformLogo, Testimonial } from "./shared/data";
import { tokens } from "./shared/tokens";

export function TrustSection() {
  return (
    <SectionContainer id="trust">
      <SectionHeading
        eyebrow="E-commerce Brands We Power"
        title="Trusted across every major commerce platform."
        sub="From Xiaohongshu and Taobao to Shopify and TikTok Shop — SZYQ AI ships content that meets each platform's bar."
        align="center"
      />

      {/* Platform logos grid */}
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
            <PlatformTile key={p.name} platform={p} />
          ))}
        </div>
      </FadeUp>

      {/* Testimonials */}
      <FadeUp delay={0.2}>
        <div style={{ marginBottom: 32, textAlign: "center" }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 2,
              color: tokens.purpleSoft,
              marginBottom: 10,
            }}
          >
            WHAT OPERATORS SAY
          </div>
          <h3
            style={{
              fontSize: "clamp(24px, 3vw, 32px)",
              fontWeight: 700,
              color: tokens.text,
              margin: 0,
              letterSpacing: "-0.02em",
            }}
          >
            From the teams already running on SZYQ AI.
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
        {TESTIMONIALS.map((t, i) => (
          <FadeUp key={t.attribution} delay={i * 0.08}>
            <TestimonialCard testimonial={t} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function PlatformTile({ platform }: { platform: PlatformLogo }) {
  return (
    <motion.div
      whileHover={{ y: -3, borderColor: "rgba(107,78,255,0.3)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        aspectRatio: "1.4 / 1",
        borderRadius: 14,
        background: "linear-gradient(180deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01))",
        border: "1px solid rgba(255,255,255,0.06)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 14,
      }}
      title={platform.name}
    >
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 8,
          background: `${platform.brandColor}26`,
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
      <div style={{ fontSize: 12, fontWeight: 500, color: tokens.textMuted, textAlign: "center" }}>
        {platform.name}
      </div>
    </motion.div>
  );
}

function TestimonialCard({ testimonial }: { testimonial: Testimonial }) {
  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        padding: 28,
        borderRadius: 18,
        background: "linear-gradient(180deg, rgba(26,26,46,0.7), rgba(16,16,32,0.7))",
        border: "1px solid rgba(255,255,255,0.07)",
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <svg
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill={tokens.purpleSoft}
        opacity={0.32}
        style={{ marginBottom: 16 }}
        aria-hidden
      >
        <path d="M6 7h4v4H8c0 2 1 3 3 3v3c-3 0-5-2-5-5V7zm10 0h4v4h-2c0 2 1 3 3 3v3c-3 0-5-2-5-5V7z" />
      </svg>

      <p
        style={{
          fontSize: 15,
          lineHeight: 1.65,
          color: tokens.text,
          fontWeight: 400,
          margin: 0,
          marginBottom: 20,
          flex: 1,
        }}
      >
        {testimonial.quote}
      </p>

      <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: tokens.text }}>
          {testimonial.attribution}
        </div>
        <div style={{ fontSize: 12, color: tokens.textFaint, marginTop: 2 }}>
          {testimonial.origin}
        </div>
      </div>
    </motion.div>
  );
}
