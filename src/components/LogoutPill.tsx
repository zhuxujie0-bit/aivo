"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { logout } from "@/lib/logout";
import { useIsMobile } from "@/hooks/useIsMobile";

export default function LogoutPill() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const isMobile = useIsMobile();

  async function handleLogout() {
    if (loading) return;
    setLoading(true);
    await logout(router);
  }

  // On mobile the fixed pill overlaps the bottom nav, and logout already lives
  // in the "我的 / More" sheet — hide it on phones to avoid the overlap and the
  // duplicate control.
  if (isMobile) return null;

  return (
    <button
      onClick={handleLogout}
      title="退出 / 回首页"
      style={{
        position: "fixed",
        bottom: 20,
        right: 20,
        zIndex: 500,
        width: 38,
        height: 38,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "50%",
        background: "rgba(16,16,26,0.94)",
        border: "1px solid rgba(255,255,255,0.09)",
        backdropFilter: "blur(10px)",
        color: "rgba(255,255,255,0.6)",
        cursor: loading ? "wait" : "pointer",
        boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
        opacity: loading ? 0.6 : 1,
        transition: "transform 0.15s, box-shadow 0.15s, background 0.15s, color 0.15s",
      }}
      onMouseEnter={(e) => {
        if (loading) return;
        (e.currentTarget as HTMLButtonElement).style.background = "rgba(107,78,255,0.22)";
        (e.currentTarget as HTMLButtonElement).style.color = "#c4b5ff";
        (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)";
        (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 6px 22px rgba(107,78,255,0.35)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "rgba(16,16,26,0.94)";
        (e.currentTarget as HTMLButtonElement).style.color = "rgba(255,255,255,0.6)";
        (e.currentTarget as HTMLButtonElement).style.transform = "translateY(0)";
        (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 4px 16px rgba(0,0,0,0.4)";
      }}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
    </button>
  );
}
