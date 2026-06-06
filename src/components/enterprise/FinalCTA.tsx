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
        padding: "clamp(80px, 14vw, 160px) 24px",
        background: tokens.bg,
        overflow: "hidden",
        textAlign: "center",
      }}
    >
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: "20%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 1100,
          maxWidth: "140vw",
          height: 700,
          background: "radial-gradient(circle, rgba(107,78,255,0.32) 0%, transparent 65%)",
          filter: "blur(40px)",
          pointerEvents: "none",
        }}
      />
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          maskImage: "radial-gradient(ellipse 60% 40% at 50% 50%, #000 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 60% 40% at 50% 50%, #000 30%, transparent 75%)",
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
            background: "rgba(107,78,255,0.10)",
            border: "1px solid rgba(107,78,255,0.28)",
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
            fontWeight: 900,
            lineHeight: 1.08,
            letterSpacing: "-0.025em",
            margin: 0,
            color: tokens.text,
          }}
        >
          {COPY.finalCTA.headlinePrefix}
          <br />
          <span
            style={{
              background: "linear-gradient(120deg, #ffffff 0%, #b8a4ff 50%, #6B4EFF 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            {COPY.finalCTA.headlineGradient}
          </span>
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
    </section>
  );
}
