"use client";

import { ReactNode, CSSProperties } from "react";
import { motion } from "framer-motion";
import { tokens, containerMax, sectionPaddingY, sectionPaddingYMobile } from "./tokens";

export function SectionContainer({
  children,
  id,
  background,
  style,
  paddingY,
}: {
  children: ReactNode;
  id?: string;
  background?: string;
  style?: CSSProperties;
  paddingY?: number;
}) {
  return (
    <section
      id={id}
      style={{
        position: "relative",
        background: background ?? tokens.bg,
        padding: `clamp(${sectionPaddingYMobile}px, 10vw, ${paddingY ?? sectionPaddingY}px) 24px`,
        overflow: "hidden",
        ...style,
      }}
    >
      <div style={{ maxWidth: containerMax, margin: "0 auto", position: "relative" }}>
        {children}
      </div>
    </section>
  );
}

export function FadeUp({
  children,
  delay = 0,
  y = 24,
  className,
  style,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: tokens.easeOut }}
      style={style}
    >
      {children}
    </motion.div>
  );
}

export function EyebrowPill({ children }: { children: ReactNode }) {
  return (
    <FadeUp y={12}>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 16px",
          borderRadius: 999,
          background: "rgba(107,78,255,0.10)",
          border: "1px solid rgba(107,78,255,0.28)",
          color: tokens.purpleSoft,
          fontSize: 13,
          fontWeight: 500,
          letterSpacing: 0.4,
          backdropFilter: "blur(8px)",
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
        {children}
      </div>
    </FadeUp>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  sub,
  align = "left",
}: {
  eyebrow?: string;
  title: ReactNode;
  sub?: ReactNode;
  align?: "left" | "center";
}) {
  return (
    <div style={{ textAlign: align, marginBottom: 64 }}>
      {eyebrow && <div style={{ marginBottom: 20 }}><EyebrowPill>{eyebrow}</EyebrowPill></div>}
      <FadeUp delay={0.05}>
        <h2
          style={{
            fontSize: "clamp(36px, 5.4vw, 60px)",
            fontWeight: 800,
            lineHeight: 1.05,
            letterSpacing: "-0.025em",
            margin: 0,
            color: tokens.text,
          }}
        >
          {title}
        </h2>
      </FadeUp>
      {sub && (
        <FadeUp delay={0.15}>
          <p
            style={{
              marginTop: 18,
              fontSize: "clamp(15px, 1.4vw, 18px)",
              lineHeight: 1.65,
              color: tokens.textMuted,
              maxWidth: align === "center" ? 640 : 720,
              marginInline: align === "center" ? "auto" : 0,
            }}
          >
            {sub}
          </p>
        </FadeUp>
      )}
    </div>
  );
}
