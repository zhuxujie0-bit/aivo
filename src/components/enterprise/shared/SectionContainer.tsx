"use client";

import { ReactNode, CSSProperties, useRef } from "react";
import { motion, useScroll, useTransform, useReducedMotion, MotionValue } from "framer-motion";
import { tokens, containerMax, sectionPaddingY, sectionPaddingYMobile } from "./tokens";

export type Theme = "dark" | "light";

export const themeStyles = {
  dark: {
    // "dark" is the DEFAULT-theme variant — all values flow through --et-*.
    // Opaque base (not transparent): middle content sections must NOT reveal the
    // 3D board behind them, or the bright ceramic washes them grey mid-scroll.
    // Only the Hero (top) and FinalCTA (bottom) stay transparent to show the 3D.
    bg: tokens.bg,
    text: tokens.text,
    textMuted: tokens.textMuted,
    textSubtle: tokens.textSubtle,
    textFaint: tokens.textFaint,
    cardBg: tokens.card,
    cardBorder: "rgba(var(--et-ink-rgb),0.07)",
    cardBorderHover: "rgba(var(--et-accent-rgb),0.36)",
    eyebrowBg: "rgba(var(--et-accent-rgb),0.10)",
    eyebrowBorder: "rgba(var(--et-accent-rgb),0.28)",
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
    cardBorderHover: "rgba(var(--et-accent-rgb),0.36)",
    eyebrowBg: "rgba(var(--et-accent-rgb),0.08)",
    eyebrowBorder: "rgba(var(--et-accent-rgb),0.22)",
    eyebrowColor: tokens.purple,
  },
} as const;

/**
 * Scroll-linked reveal hook (Apple/Linear-style chapter entrance).
 *
 * Tracks a target element's progress through the viewport and maps the *entry*
 * portion (["start end","start center"] — i.e. from when the top edge first
 * appears until it reaches the vertical center) onto subtle opacity / y / scale
 * curves. Everything is transform + opacity only, so it stays on the compositor.
 *
 * When `prefers-reduced-motion` is set (or `enabled` is false) the hook returns
 * `active: false` and the consumers render fully-visible, untransformed content.
 */
function useScrollReveal(
  target: React.RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  const prefersReduced = useReducedMotion();
  const active = enabled && !prefersReduced;

  const { scrollYProgress } = useScroll({
    target,
    // Entry window: from "top edge enters bottom of viewport" to
    // "top edge reaches the vertical center of the viewport".
    offset: ["start end", "start center"],
  });

  // Readability over drama: sections stay FULLY opaque regardless of scroll
  // position (the old [0.4,1] curve left off-center sections dimmed/"灰蒙蒙" and
  // the body text unreadable on the live landing). Keep the subtle y/scale rise as
  // the entrance — that reads as motion without ever hurting legibility.
  const opacity = useTransform(scrollYProgress, [0, 1], [1, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [40, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.97, 1]);

  return { active, opacity, y, scale, scrollYProgress };
}

export function SectionContainer({
  children,
  id,
  theme = "dark",
  style,
  paddingY,
  scrollReveal = true,
}: {
  children: ReactNode;
  id?: string;
  theme?: Theme;
  style?: CSSProperties;
  paddingY?: number;
  /** Scroll-linked chapter reveal on the inner container. Default on. */
  scrollReveal?: boolean;
}) {
  const t = themeStyles[theme];
  const ref = useRef<HTMLElement | null>(null);
  const { active, opacity, y, scale } = useScrollReveal(ref, scrollReveal);

  return (
    <section
      ref={ref}
      id={id}
      style={{
        position: "relative",
        background: t.bg,
        color: t.text,
        // Generous Apple-rhythm vertical breathing room. Mobile floor bumped a
        // touch so each "chapter" gets air on small screens too.
        padding: `clamp(${sectionPaddingYMobile}px, 11vw, ${paddingY ?? sectionPaddingY}px) 24px`,
        overflow: "hidden",
        // 锚点平滑滚动时为固定导航栏（~74px）留出空隙，避免标题被遮挡（与 /official 一致）。
        scrollMarginTop: 88,
        ...style,
      }}
    >
      <motion.div
        style={
          active
            ? {
                maxWidth: containerMax,
                margin: "0 auto",
                position: "relative",
                opacity,
                y,
                scale,
                willChange: "transform, opacity",
              }
            : { maxWidth: containerMax, margin: "0 auto", position: "relative" }
        }
      >
        {children}
      </motion.div>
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

/**
 * Inner heading wrapper that follows the parent section's reveal style.
 *
 * Uses the SAME scroll-linked entry curve as SectionContainer so the heading
 * "settles" with its chapter instead of firing a separate whileInView fade.
 * The eyebrow keeps its original FadeUp (it's a short pill, no double-up jar).
 * Falls back to a plain div when reduced motion is requested.
 */
function HeadingReveal({
  children,
  scaleOff = false,
  style,
}: {
  children: ReactNode;
  /** Headings don't scale (avoids text reflow shimmer); sub-copy may. */
  scaleOff?: boolean;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start center"],
  });
  // Headings stay fully opaque (was [0.4,1] → dimmed/unreadable off-center). Keep
  // the subtle y/scale settle as the entrance motion.
  const opacity = useTransform(scrollYProgress, [0, 1], [1, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [28, 0]);
  const scaleMv: MotionValue<number> = useTransform(scrollYProgress, [0, 1], [0.98, 1]);

  if (prefersReduced) {
    return (
      <div ref={ref} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      ref={ref}
      style={{
        ...style,
        opacity,
        y,
        ...(scaleOff ? {} : { scale: scaleMv }),
        willChange: "transform, opacity",
      }}
    >
      {children}
    </motion.div>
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
      <HeadingReveal scaleOff>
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
      </HeadingReveal>
      {sub && (
        <HeadingReveal>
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
        </HeadingReveal>
      )}
    </div>
  );
}
