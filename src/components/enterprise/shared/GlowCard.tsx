"use client";

import { forwardRef, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { tokens } from "./tokens";

// On-brand glowing gradients (purple / blue / cyan family), shared across all
// home-page cards so the glow treatment is consistent. Originally defined on the
// testimonial cards; lifted here for reuse.
export const GLOW_GRADIENTS = [
  "linear-gradient(137deg, #6B4EFF 0%, #9B6BFF 45%, #5FDFDF 100%)",
  "linear-gradient(137deg, #3B82F6 0%, #9B6BFF 45%, #E0AEFF 100%)",
  "linear-gradient(137deg, #5FDFDF 0%, #3B82F6 45%, #6B4EFF 100%)",
] as const;

type GlowCardProps = {
  /** One of GLOW_GRADIENTS (or any CSS gradient string). */
  gradient: string;
  radius?: number;
  glowOpacity?: number;
  glowBlur?: number;
  hoverLift?: number;
  /** Solid/gradient fill for the card interior (sits inside the gradient border). */
  cardBg?: string;
  className?: string;
  /** Layout styles for the card surface (padding / flex / aspectRatio …). */
  style?: CSSProperties;
  children: ReactNode;
};

// Reproduces the testimonial-card treatment: a soft blurred gradient glow behind
// the card + a gradient border via background-clip. Pass the card's inner content
// as children; the forwarded ref lands on the outer wrapper (useful for useInView).
export const GlowCard = forwardRef<HTMLDivElement, GlowCardProps>(function GlowCard(
  {
    gradient,
    radius = 20,
    glowOpacity = 0.4,
    glowBlur = 42,
    hoverLift = -4,
    cardBg = "linear-gradient(180deg, #14141f, #0d0d18)",
    className,
    style,
    children,
  },
  ref
) {
  return (
    <div ref={ref} className="group" style={{ position: "relative", height: "100%" }}>
      {/* Soft glow behind the card */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: radius,
          background: gradient,
          filter: `blur(${glowBlur}px)`,
          opacity: glowOpacity,
          pointerEvents: "none",
        }}
      />
      {/* Foreground card with gradient border via background-clip */}
      <motion.div
        whileHover={{ y: hoverLift }}
        transition={{ duration: 0.28, ease: tokens.easeOut }}
        className={className}
        style={{
          position: "relative",
          zIndex: 1,
          height: "100%",
          borderRadius: radius,
          border: "1.5px solid transparent",
          background: `${cardBg} padding-box, ${gradient} border-box`,
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          overflow: "hidden",
          ...style,
        }}
      >
        {children}
      </motion.div>
    </div>
  );
});
