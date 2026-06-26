"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { tokens } from "./tokens";
import { COPY } from "./data";

export function WeChatModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: tokens.easeOut }}
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(3,3,10,0.78)",
            backdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 24,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: 0.35, ease: tokens.easeOut }}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 420,
              width: "100%",
              background: tokens.card,
              border: `1px solid ${tokens.border}`,
              borderRadius: 24,
              padding: 40,
              boxShadow: "0 40px 96px -36px rgba(38,49,107,0.45), 0 0 60px rgba(var(--et-accent-rgb),0.10)",
              position: "relative",
              textAlign: "center",
            }}
          >
            <button
              onClick={onClose}
              aria-label="关闭"
              style={{
                position: "absolute",
                top: 14,
                right: 14,
                width: 32,
                height: 32,
                borderRadius: 999,
                background: tokens.cardSubtle,
                border: `1px solid ${tokens.border}`,
                color: tokens.textMuted,
                cursor: "pointer",
                fontSize: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              ×
            </button>

            <div
              style={{
                display: "inline-flex",
                width: 56,
                height: 56,
                borderRadius: 16,
                background: tokens.purpleGradient,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 18,
                boxShadow: `0 12px 32px ${tokens.purpleGlow}`,
              }}
            >
              <svg width="28" height="28" viewBox="0 0 24 24" fill="#fff">
                <path d="M9.5 4C5.36 4 2 6.69 2 10c0 1.89 1.08 3.56 2.78 4.66l-.74 2.34 2.62-1.45c.74.21 1.52.34 2.34.36-.13-.5-.2-1.02-.2-1.56 0-3.31 3.36-6 7.5-6 .26 0 .51.02.76.04C16.4 5.66 13.27 4 9.5 4zm-3 3a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm6 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM22 14.5c0-2.76-2.91-5-6.5-5s-6.5 2.24-6.5 5 2.91 5 6.5 5c.59 0 1.16-.06 1.7-.18l1.95 1.18-.54-1.74C20.39 17.69 22 16.21 22 14.5zm-9 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5zm5 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5z" />
              </svg>
            </div>

            <h3
              style={{
                fontSize: 22,
                fontWeight: 700,
                margin: "0 0 6px",
                color: tokens.text,
                letterSpacing: "-0.01em",
              }}
            >
              {COPY.modal.title}
            </h3>
            <p style={{ fontSize: 14, color: tokens.textMuted, margin: "0 0 24px", lineHeight: 1.7 }}>
              {COPY.modal.sub}
            </p>

            <div
              style={{
                width: 220,
                height: 220,
                margin: "0 auto 22px",
                borderRadius: 18,
                background: "#fff",
                padding: 14,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
                overflow: "hidden",
              }}
            >
              <img
                src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/wechat-qr.png"
                alt="WeChat QR"
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                onError={(e) => {
                  const el = e.currentTarget;
                  el.style.display = "none";
                  const sib = el.nextElementSibling as HTMLElement | null;
                  if (sib) sib.style.display = "flex";
                }}
              />
              <div
                style={{
                  display: "none",
                  position: "absolute",
                  inset: 14,
                  background: "repeating-conic-gradient(#1a1a2e 0deg 25deg, #fff 25deg 50deg)",
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  color: "#1a1a2e",
                  fontWeight: 700,
                  textAlign: "center",
                  padding: 8,
                }}
              >
                请上传二维码至
                <br />
                public/enterprise/wechat-qr.png
              </div>
            </div>

            <div
              style={{
                background: "rgba(var(--et-accent-rgb),0.08)",
                border: "1px solid rgba(var(--et-accent-rgb),0.22)",
                borderRadius: 10,
                padding: "12px 14px",
                fontSize: 13,
                color: tokens.text,
              }}
            >
              <span style={{ color: tokens.textSubtle, marginRight: 8 }}>{COPY.modal.idLabel}</span>
              <span style={{ fontWeight: 600, letterSpacing: 0.3 }}>winston-su</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
