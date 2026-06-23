"use client";

import { ReactNode, CSSProperties } from "react";
import { motion } from "framer-motion";
import { tokens } from "./tokens";

export function PrimaryCTA({
  children,
  onClick,
  style,
}: {
  children: ReactNode;
  onClick?: () => void;
  style?: CSSProperties;
}) {
  return (
    <motion.button
      onClick={onClick}
      whileHover={{ y: -2, boxShadow: "0 16px 40px rgba(var(--et-accent-rgb),0.55)" }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2, ease: tokens.easeOut }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "16px 28px",
        borderRadius: 999,
        background: tokens.purpleGradient,
        border: "none",
        color: "#fff",
        fontSize: 15,
        fontWeight: 600,
        letterSpacing: 0.2,
        cursor: "pointer",
        fontFamily: "inherit",
        boxShadow: "0 10px 30px rgba(var(--et-accent-rgb),0.4)",
        ...style,
      }}
    >
      {children}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12h14M13 5l7 7-7 7" />
      </svg>
    </motion.button>
  );
}

export function SecondaryCTA({
  children,
  onClick,
  style,
}: {
  children: ReactNode;
  onClick?: () => void;
  style?: CSSProperties;
}) {
  return (
    <motion.button
      onClick={onClick}
      whileHover={{ y: -2, borderColor: "rgba(var(--et-accent-rgb),0.48)", background: "rgba(var(--et-accent-rgb),0.06)" }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2, ease: tokens.easeOut }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "16px 26px",
        borderRadius: 999,
        background: "rgba(var(--et-ink-rgb),0.03)",
        border: "1px solid rgba(var(--et-ink-rgb),0.14)",
        color: "var(--et-text)",
        fontSize: 15,
        fontWeight: 500,
        letterSpacing: 0.2,
        cursor: "pointer",
        fontFamily: "inherit",
        ...style,
      }}
    >
      {children}
    </motion.button>
  );
}
