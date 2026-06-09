"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { NAV_ITEMS, COPY } from "./shared/data";
import { tokens, containerMax } from "./shared/tokens";

export function Nav({ onCTAClick }: { onCTAClick: () => void }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", h);
    return () => window.removeEventListener("scroll", h);
  }, []);

  return (
    <motion.nav
      className="enterprise-nav-mobile"
      initial={{ y: -40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: tokens.easeOut }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        background: scrolled ? "rgba(6,6,18,0.78)" : "transparent",
        backdropFilter: scrolled ? "blur(16px) saturate(140%)" : "none",
        borderBottom: scrolled ? "1px solid rgba(255,255,255,0.06)" : "1px solid transparent",
        transition: "background 0.3s, border-color 0.3s, backdrop-filter 0.3s",
      }}
    >
      <div
        style={{
          maxWidth: containerMax,
          margin: "0 auto",
          padding: "16px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        <a href="#hero" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: tokens.purpleGradient,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: `0 6px 18px ${tokens.purpleGlow}`,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff">
              <path d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.18L19.5 8 12 11.82 4.5 8 12 4.18zM4 9.84l7 3.62v8.04l-7-3.62V9.84zm9 11.66v-8.04l7-3.62v8.04l-7 3.62z" />
            </svg>
          </div>
          <span
            style={{
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: "-0.01em",
              color: tokens.text,
            }}
          >
            SZYQ AI
          </span>
        </a>

        <div
          style={{
            display: "flex",
            gap: 32,
            alignItems: "center",
            position: "absolute",
            left: "50%",
            transform: "translateX(-50%)",
          }}
          className="enterprise-nav-center"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              style={{
                fontSize: 14,
                color: tokens.textMuted,
                textDecoration: "none",
                fontWeight: 500,
                transition: "color 0.2s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = tokens.text)}
              onMouseLeave={(e) => (e.currentTarget.style.color = tokens.textMuted)}
            >
              {item.label}
            </a>
          ))}
        </div>

        <motion.button
          className="nav-cta"
          onClick={onCTAClick}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.97 }}
          style={{
            padding: "10px 20px",
            borderRadius: 999,
            background: tokens.purpleGradient,
            border: "none",
            color: "#fff",
            fontSize: 14,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: "inherit",
            boxShadow: "0 6px 18px rgba(107,78,255,0.36)",
          }}
        >
          {COPY.nav.cta}
        </motion.button>
      </div>

      <style>{`
        @media (max-width: 880px) {
          .enterprise-nav-center { display: none !important; }
        }
        @media (max-width: 640px) {
          /* Always show blurred backdrop on mobile so content underneath stays legible */
          .enterprise-nav-mobile {
            background: rgba(6,6,18,0.78) !important;
            backdrop-filter: blur(16px) saturate(140%) !important;
            -webkit-backdrop-filter: blur(16px) saturate(140%) !important;
            border-bottom: 1px solid rgba(255,255,255,0.06) !important;
          }
          .enterprise-nav-mobile > div { padding: 12px 16px !important; }
          .enterprise-nav-mobile .nav-cta { padding: 8px 16px !important; font-size: 13px !important; }
        }
      `}</style>
    </motion.nav>
  );
}
