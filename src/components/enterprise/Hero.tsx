"use client";

import { motion } from "framer-motion";
import { tokens } from "./shared/tokens";
import { PrimaryCTA, SecondaryCTA } from "./shared/CTAButton";

export function Hero({ onPrimaryCTA, onSecondaryCTA }: { onPrimaryCTA: () => void; onSecondaryCTA: () => void }) {
  return (
    <section
      id="hero"
      style={{
        position: "relative",
        minHeight: "100vh",
        background: tokens.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "140px 24px 100px",
        overflow: "hidden",
      }}
    >
      {/* Background layers */}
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
        {/* Eyebrow */}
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
          Enterprise AI · Built for Fortune 500
        </motion.div>

        {/* Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: 0.2, ease: tokens.easeOut }}
          style={{
            fontSize: "clamp(40px, 6.6vw, 80px)",
            fontWeight: 800,
            lineHeight: 1.02,
            letterSpacing: "-0.035em",
            margin: 0,
            color: tokens.text,
            maxWidth: 980,
            marginInline: "auto",
          }}
        >
          Enterprise AI That Works Like
          <br />
          <span
            style={{
              background: "linear-gradient(120deg, #ffffff 0%, #b8a4ff 50%, #6B4EFF 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            Your Best Employee
          </span>
        </motion.h1>

        {/* Sub */}
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.4, ease: tokens.easeOut }}
          style={{
            marginTop: 28,
            fontSize: "clamp(16px, 1.5vw, 19px)",
            lineHeight: 1.6,
            color: tokens.textMuted,
            maxWidth: 680,
            marginInline: "auto",
          }}
        >
          Deploy AI agents, automations, and intelligent workflows that
          operate 24/7 across your business.
        </motion.p>

        {/* CTAs */}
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
          <PrimaryCTA onClick={onPrimaryCTA}>Book Strategy Call</PrimaryCTA>
          <SecondaryCTA onClick={onSecondaryCTA}>View Solutions</SecondaryCTA>
        </motion.div>

        {/* Floating preview cards */}
        <div
          style={{
            marginTop: 96,
            position: "relative",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 24,
            maxWidth: 1080,
            marginInline: "auto",
          }}
        >
          <FloatingAgentCard />
          <FloatingKnowledgeCard />
        </div>
      </div>
    </section>
  );
}

function FloatingAgentCard() {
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
            <path d="M12 2a3 3 0 0 1 3 3v2h1a4 4 0 0 1 4 4v2a4 4 0 0 1-4 4h-1v2a3 3 0 0 1-6 0v-2H8a4 4 0 0 1-4-4v-2a4 4 0 0 1 4-4h1V5a3 3 0 0 1 3-3z" />
          </svg>
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: tokens.text }}>AI Operations Agent</div>
          <div style={{ fontSize: 11, color: tokens.textFaint }}>Q3 Roadmap · 4 tasks queued</div>
        </div>
        <div
          style={{
            marginLeft: "auto",
            padding: "3px 8px",
            borderRadius: 999,
            background: "rgba(34,197,94,0.14)",
            border: "1px solid rgba(34,197,94,0.32)",
            color: "#7FE19B",
            fontSize: 10,
            fontWeight: 600,
            letterSpacing: 0.4,
          }}
        >
          ACTIVE
        </div>
      </div>

      {[
        { label: "Draft Q3 board update", state: "Done", color: "#7FE19B" },
        { label: "Reconcile sales pipeline", state: "Running", color: tokens.purpleSoft },
        { label: "Brief CFO on burn variance", state: "Queued", color: tokens.textFaint },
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

function FloatingKnowledgeCard() {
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
        <span style={{ fontSize: 12.5, color: tokens.text }}>
          What was our Q2 churn driver?
        </span>
      </div>

      <div style={{ fontSize: 11, color: tokens.purpleSoft, fontWeight: 600, marginBottom: 10, letterSpacing: 0.4 }}>
        ANSWER · 3 SOURCES
      </div>
      <div style={{ fontSize: 12.5, color: tokens.textMuted, lineHeight: 1.6, marginBottom: 14 }}>
        Q2 churn was driven primarily by mid-market onboarding friction.
        Time-to-value extended past 21 days in 64% of churned accounts.
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {["QBR · Q2-2025", "Gong · churn cohort", "CSM notes"].map((src) => (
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
