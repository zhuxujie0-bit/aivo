"use client";

import { motion } from "framer-motion";
import { tokens } from "./shared/tokens";
import { COPY } from "./shared/data";
import { PrimaryCTA } from "./shared/CTAButton";

export function FinalCTA({ onCTAClick }: { onCTAClick: () => void }) {
  return (
    <section
      style={{
        position: "relative",
        padding: "clamp(64px, 9vw, 128px) 24px",
        background: "transparent",
        overflow: "hidden",
        textAlign: "center",
      }}
    >
      {/* Dark island — a rounded near-black card inset on the light page.
          data-theme="dark" scope flips every --et-* inside to the dark palette so
          the white headline, luminous szyq-glow, white dot-grid and indigo aurora
          read as a cinematic product-launch closing band on the light page. */}
      <div
        data-theme="dark"
        style={{
          position: "relative",
          maxWidth: 1180,
          margin: "0 auto",
          padding: "clamp(72px, 12vw, 152px) 24px",
          borderRadius: "clamp(28px, 4vw, 44px)",
          overflow: "hidden",
          background: "radial-gradient(120% 140% at 50% -10%, #14162a 0%, #0a0b14 55%, #06070b 100%)",
          border: "1px solid rgba(120,139,255,0.14)",
          boxShadow: "0 50px 120px -50px rgba(38,49,107,0.6), inset 0 1px 0 rgba(255,255,255,0.06)",
        }}
      >
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: "10%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 1100,
          maxWidth: "140vw",
          height: 700,
          background: "radial-gradient(circle, rgba(124,139,255,0.32) 0%, transparent 60%)",
          opacity: 0.7,
          filter: "blur(60px)",
          pointerEvents: "none",
        }}
      />
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "radial-gradient(rgba(var(--et-ink-rgb),0.06) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          maskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 80%)",
        }}
      />

      <div style={{ position: "relative", maxWidth: 900, margin: "0 auto" }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: tokens.easeOut }}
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
            marginBottom: 32,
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
          {COPY.finalCTA.eyebrow}
        </motion.div>

        <motion.h2
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.8, delay: 0.1, ease: tokens.easeOut }}
          style={{
            fontSize: "clamp(40px, 6.5vw, 80px)",
            fontWeight: 600,
            lineHeight: 1.06,
            letterSpacing: "-0.04em",
            margin: 0,
            color: tokens.text,
          }}
        >
          {COPY.finalCTA.headlinePrefix}
          <br />
          <span className="szyq-glow">{COPY.finalCTA.headlineGradient}</span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7, delay: 0.25, ease: tokens.easeOut }}
          style={{
            marginTop: 24,
            fontSize: "clamp(15px, 1.5vw, 18px)",
            lineHeight: 1.7,
            color: tokens.textMuted,
            maxWidth: 620,
            marginInline: "auto",
          }}
        >
          {COPY.finalCTA.sub}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7, delay: 0.4, ease: tokens.easeOut }}
          style={{ marginTop: 40, display: "flex", justifyContent: "center" }}
        >
          <PrimaryCTA onClick={onCTAClick}>{COPY.finalCTA.button}</PrimaryCTA>
        </motion.div>
      </div>
      </div>
    </section>
  );
}
