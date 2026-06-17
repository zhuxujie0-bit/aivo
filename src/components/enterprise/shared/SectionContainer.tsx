"use client";

import { ReactNode, CSSProperties } from "react";
import { motion } from "framer-motion";
import { tokens, containerMax, sectionPaddingY, sectionPaddingYMobile } from "./tokens";

export type Theme = "dark" | "light";

export const themeStyles = {
  dark: {
    bg: tokens.bg,
    text: tokens.text,
    textMuted: tokens.textMuted,
    textSubtle: tokens.textSubtle,
    textFaint: tokens.textFaint,
    cardBg: "linear-gradient(180deg, rgba(26,26,46,0.70), rgba(18,18,36,0.70))",
    cardBorder: "rgba(255,255,255,0.07)",
    cardBorderHover: "rgba(107,78,255,0.36)",
    eyebrowBg: "rgba(107,78,255,0.10)",
    eyebrowBorder: "rgba(107,78,255,0.28)",
    eyebrowColor: tokens.purpleSoft,
  },
  light: {
    bg: "#fafafa",
    text: "#0a0a14",
    textMuted: "rgba(10,10,20,0.72)",
    textSubtle: "rgba(10,10,20,0.55)",
    textFaint: "rgba(10,10,20,0.35)",
    cardBg: "#ffffff",
    cardBorder: "rgba(10,10,20,0.07)",
    cardBorderHover: "rgba(107,78,255,0.36)",
    eyebrowBg: "rgba(107,78,255,0.08)",
    eyebrowBorder: "rgba(107,78,255,0.22)",
    eyebrowColor: tokens.purple,
  },
} as const;

export function SectionContainer({
  children,
  id,
  theme = "dark",
  style,
  paddingY,
}: {
  children: ReactNode;
  id?: string;
  theme?: Theme;
  style?: CSSProperties;
  paddingY?: number;
}) {
  const t = themeStyles[theme];
  return (
    <section
      id={id}
      style={{
        position: "relative",
        background: t.bg,
        color: t.text,
        padding: `clamp(${sectionPaddingYMobile}px, 10vw, ${paddingY ?? sectionPaddingY}px) 24px`,
        overflow: "hidden",
        // 锚点平滑滚动时为固定导航栏（~74px）留出空隙，避免标题被遮挡（与 /official 一致）。
        scrollMarginTop: 88,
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

export function EyebrowPill({ children, theme = "dark" }: { children: ReactNode; theme?: Theme }) {
  const t = themeStyles[theme];
  return (
    <FadeUp y={12}>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 16px",
          borderRadius: 999,
          background: t.eyebrowBg,
          border: `1px solid ${t.eyebrowBorder}`,
          color: t.eyebrowColor,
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
  theme = "dark",
}: {
  eyebrow?: string;
  title: ReactNode;
  sub?: ReactNode;
  align?: "left" | "center";
  theme?: Theme;
}) {
  const t = themeStyles[theme];
  return (
    <div style={{ textAlign: align, marginBottom: 64 }}>
      {eyebrow && (
        <div style={{ marginBottom: 20 }}>
          <EyebrowPill theme={theme}>{eyebrow}</EyebrowPill>
        </div>
      )}
      <FadeUp delay={0.05}>
        <h2
          style={{
            fontSize: "clamp(36px, 5.4vw, 60px)",
            fontWeight: 800,
            lineHeight: 1.1,
            letterSpacing: "-0.02em",
            margin: 0,
            color: t.text,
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
              color: t.textMuted,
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
