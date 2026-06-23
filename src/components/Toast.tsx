"use client";

import { useTheme } from "@/components/uiPrefs";

interface ToastProps {
  message: string;
  /**
   * "sidebar" — anchored bottom-left clear of the 85px desktop sidebar.
   * "center"  — centered above the mobile bottom-nav / on standalone pages.
   * Defaults to "center".
   */
  placement?: "sidebar" | "center";
}

// Shared toast element. Visual matches the original Sidebar toast (card bg,
// purple-tinted border). Each host keeps its own `toast` state + timeout and
// renders this when a message is present, so the look stays identical across
// the Sidebar, the mobile sheet, and the Support page.
export default function Toast({ message, placement = "center" }: ToastProps) {
  const { tokens, mode } = useTheme();

  const position: React.CSSProperties =
    placement === "sidebar"
      ? { bottom: 24, left: 100 }
      : { bottom: 76, left: "50%", transform: "translateX(-50%)" };

  return (
    <div
      style={{
        position: "fixed",
        ...position,
        maxWidth: "min(360px, calc(100vw - 32px))",
        background: tokens.card,
        border: "1px solid var(--et-border-strong)",
        borderRadius: 10,
        padding: "10px 16px",
        fontSize: 13,
        color: tokens.text,
        textAlign: "center",
        zIndex: 600,
        boxShadow:
          mode === "light"
            ? "0 4px 16px rgba(26,26,46,0.12)"
            : "0 4px 16px rgba(0,0,0,0.4)",
        pointerEvents: "none",
      }}
    >
      {message}
    </div>
  );
}
