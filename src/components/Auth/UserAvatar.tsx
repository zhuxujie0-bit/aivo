"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// ── Types ─────────────────────────────────────────────────────────────────────

interface UserInfo {
  nickname: string;
  phone: string;
  avatarUrl: string;
}

interface UserAvatarProps {
  /** External onLogin trigger (open modal) */
  onLoginClick?: () => void;
  /** Whether the user is logged in (from parent) */
  loggedIn?: boolean;
  /** For banner "登录" button style */
  variant?: "sidebar" | "banner";
}

// ── Styles ────────────────────────────────────────────────────────────────────

const AVATAR_SIZE = 38;

// ── Component ─────────────────────────────────────────────────────────────────

export default function UserAvatar({ onLoginClick, variant = "sidebar" }: UserAvatarProps) {
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [loading, setLoading] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // ── Fetch user from cookies on mount ─────────────────────────────────────
  useEffect(() => {
    const name = getCookie("szyqai_user_name");
    const phone = getCookie("szyqai_user_phone");
    const avatar = getCookie("szyqai_user_avatar");
    if (phone) {
      setUser({ nickname: name || "", phone, avatarUrl: avatar || "" });
    }
  }, []);

  // ── Listen for storage/auth changes ──────────────────────────────────────
  useEffect(() => {
    const check = () => {
      const phone = getCookie("szyqai_user_phone");
      if (phone) {
        setUser({
          nickname: getCookie("szyqai_user_name") || "",
          phone,
          avatarUrl: getCookie("szyqai_user_avatar") || "",
        });
      } else {
        setUser(null);
      }
    };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);

  // ── Click outside to close menu ──────────────────────────────────────────
  useEffect(() => {
    if (!showMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showMenu]);

  const handleLogout = async () => {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch { /* best-effort */ }
    setUser(null);
    setShowMenu(false);
    setLoading(false);
    router.push("/");
    window.location.reload();
  };

  // ── Not logged in ────────────────────────────────────────────────────────
  if (!user) {
    if (variant === "banner") {
      return (
        <button
          onClick={onLoginClick}
          style={{
            padding: "8px 22px", borderRadius: 8,
            border: "1px solid rgba(107,78,255,0.5)",
            background: "rgba(107,78,255,0.12)",
            color: "#fff", fontSize: 14, fontWeight: 600,
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
            transition: "background 0.2s",
          }}
        >
          登录
        </button>
      );
    }

    return (
      <div
        onClick={onLoginClick}
        style={{
          width: AVATAR_SIZE, height: AVATAR_SIZE,
          borderRadius: "50%", background: "#2a2a4a",
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer", border: "1px solid rgba(255,255,255,0.1)",
          transition: "border-color 0.2s",
        }}
        title="登录"
      >
        <svg width="18" height="18" fill="rgba(255,255,255,0.5)" viewBox="0 0 24 24">
          <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v1h20v-1c0-3.3-6.7-5-10-5z" />
        </svg>
      </div>
    );
  }

  // ── Logged in ────────────────────────────────────────────────────────────
  const initial = user.nickname?.charAt(0)?.toUpperCase() || user.phone.slice(-1);

  return (
    <div style={{ position: "relative" }} ref={menuRef}>
      <div
        onClick={() => setShowMenu((v) => !v)}
        style={{
          width: AVATAR_SIZE, height: AVATAR_SIZE,
          borderRadius: "50%", overflow: "hidden",
          cursor: "pointer",
          border: "2px solid rgba(107,78,255,0.4)",
          boxShadow: "0 2px 8px rgba(107,78,255,0.2)",
          transition: "transform 0.15s, box-shadow 0.15s",
          display: "flex", alignItems: "center", justifyContent: "center",
          background: "linear-gradient(135deg, #6B4EFF, #3B1F8C)",
          flexShrink: 0,
        }}
      >
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt=""
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <span style={{
            color: "#fff", fontSize: 16, fontWeight: 700,
            fontFamily: "'Inter', 'Noto Sans SC', sans-serif",
          }}>
            {initial}
          </span>
        )}
      </div>

      {/* Dropdown */}
      {showMenu && (
        <div
          style={{
            position: "fixed",
            bottom: 90,
            left: 95,
            background: "#1a1a2e",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 12,
            minWidth: 180,
            zIndex: 200,
            boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
            overflow: "hidden",
          }}
        >
          {/* User info header */}
          <div style={{
            padding: "14px 16px",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            display: "flex", alignItems: "center", gap: 12,
          }}>
            <div style={{
              width: 42, height: 42, borderRadius: "50%",
              background: "linear-gradient(135deg, #6B4EFF, #3B1F8C)",
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}>
              <span style={{ color: "#fff", fontSize: 17, fontWeight: 700 }}>{initial}</span>
            </div>
            <div style={{ overflow: "hidden" }}>
              <div style={{ color: "#fff", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {user.nickname || "用户"}
              </div>
              <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 2 }}>
                {user.phone}
              </div>
            </div>
          </div>

          {/* Menu items */}
          <button
            onClick={() => { router.push("/agent/userCenter"); setShowMenu(false); }}
            style={menuItemStyle}
          >
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            个人中心
          </button>

          <button
            onClick={() => { setShowMenu(false); }}
            style={menuItemStyle}
          >
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
            订阅与开票
          </button>

          <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
            <button
              onClick={handleLogout}
              disabled={loading}
              style={{ ...menuItemStyle, color: "#ff6b6b" }}
            >
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              {loading ? "退出中..." : "退出登录"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

const menuItemStyle: React.CSSProperties = {
  width: "100%", padding: "10px 16px",
  background: "none", border: "none",
  color: "rgba(255,255,255,0.8)", fontSize: 13,
  textAlign: "left", cursor: "pointer",
  display: "flex", alignItems: "center", gap: 10,
  fontFamily: "'Noto Sans SC', sans-serif",
  transition: "background 0.15s",
};
