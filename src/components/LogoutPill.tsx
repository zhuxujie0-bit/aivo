"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LogoutPill() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    if (loading) return;
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {}
    router.push("/");
    router.refresh();
  }

  return (
    <button
      onClick={handleLogout}
      style={{
        position: "fixed",
        bottom: 20,
        right: 20,
        zIndex: 500,
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "9px 16px",
        borderRadius: 999,
        background: "rgba(20,20,30,0.85)",
        border: "1px solid rgba(255,255,255,0.12)",
        backdropFilter: "blur(10px)",
        color: "rgba(255,255,255,0.85)",
        fontSize: 13,
        fontWeight: 600,
        cursor: loading ? "wait" : "pointer",
        fontFamily: "'Noto Sans SC', sans-serif",
        boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
        opacity: loading ? 0.6 : 1,
        transition: "transform 0.15s, box-shadow 0.15s, background 0.15s",
      }}
      onMouseEnter={(e) => {
        if (loading) return;
        (e.currentTarget as HTMLButtonElement).style.background = "rgba(107,78,255,0.2)";
        (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)";
        (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 6px 22px rgba(107,78,255,0.35)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "rgba(20,20,30,0.85)";
        (e.currentTarget as HTMLButtonElement).style.transform = "translateY(0)";
        (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 4px 16px rgba(0,0,0,0.4)";
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      退出 / 回首页
    </button>
  );
}
