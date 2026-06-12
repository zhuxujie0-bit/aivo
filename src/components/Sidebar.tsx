"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { LogoMark } from "@/components/Logo";
import TopUpModal from "@/components/Pay/TopUpModal";

const navItems = [
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
        <polyline points="9,22 9,12 15,12 15,22" />
      </svg>
    ),
    label: "创意",
    href: "/agent/create",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
      </svg>
    ),
    label: "AI工具",
    href: "/agent/aiTool",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
      </svg>
    ),
    label: "品牌",
    href: "/agent/brand",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
        <polygon points="9,17 9,11 15,14" fill="currentColor" stroke="none" />
      </svg>
    ),
    label: "我的资产",
    href: "/agent/asset",
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const isMobile = useIsMobile();
  const [showQR, setShowQR] = useState(true);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showTopUp, setShowTopUp] = useState(false);
  // 算力余额：当前无余额查询接口（contract: alipay-payment.md 未暴露 /api/user/credits，
  // /api/user/me 也不含 credits）。先展示充值成功后返回的 balance；
  // TODO(contract): 后端补充余额接口后，在此 fetch 初始余额。
  const [balance, setBalance] = useState<number | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
  }

  function handleClickOutside() {
    if (showUserMenu) setShowUserMenu(false);
  }

  if (isMobile) {
    return (
      <>
      <nav
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          height: 60,
          background: "#111118",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-around",
          zIndex: 50,
        }}
      >
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
                color: isActive ? "#ffffff" : "rgba(255,255,255,0.45)",
                textDecoration: "none",
                flex: 1,
                height: "100%",
              }}
            >
              <span style={{ fontWeight: isActive ? "bold" : "normal" }}>{item.icon}</span>
              <span style={{ fontSize: 10, fontWeight: isActive ? "700" : "400" }}>{item.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setShowTopUp(true)}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 2,
            flex: 1,
            height: "100%",
            background: "none",
            border: "none",
            cursor: "pointer",
          }}
        >
          <span style={{ fontSize: 16, color: "#6B4EFF" }}>＋</span>
          <span style={{ fontSize: 10, fontWeight: "700", color: "#6B4EFF" }}>充值</span>
        </button>
        <Link
          href="/agent/pricing"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 2,
            flex: 1,
            height: "100%",
            textDecoration: "none",
          }}
        >
          <span style={{ fontSize: 16, color: "#FFD700" }}>✦</span>
          <span style={{ fontSize: 10, fontWeight: "700", color: "#FFD700" }}>VIP</span>
        </Link>
      </nav>
      <TopUpModal
        open={showTopUp}
        onClose={() => setShowTopUp(false)}
        onPaid={(b) => setBalance(b)}
      />
      </>
    );
  }

  return (
    <>
    {showUserMenu && (
      <div
        style={{ position: "fixed", inset: 0, zIndex: 199 }}
        onClick={handleClickOutside}
      />
    )}
    <aside
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        height: "100dvh",
        width: "85px",
        background: "#111118",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        zIndex: 50,
        borderRight: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {/* Logo */}
      <div style={{ padding: "20px 0 12px", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div
          style={{
            position: "relative",
            filter: "drop-shadow(0 0 12px rgba(107,78,255,0.35))",
          }}
        >
          <LogoMark size={44} />
          <span
            style={{
              position: "absolute",
              top: -4,
              right: -4,
              fontSize: 8,
              color: "#ccc",
              fontFamily: "serif",
            }}
          >
            ™
          </span>
        </div>
      </div>

      {/* Nav Items */}
      <nav style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: "100%", flex: 1, paddingTop: 8 }}>
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: 60,
                gap: 4,
                color: isActive ? "#ffffff" : "rgba(255,255,255,0.45)",
                textDecoration: "none",
                transition: "color 0.2s",
              }}
            >
              <span style={{ fontWeight: isActive ? "bold" : "normal" }}>{item.icon}</span>
              <span style={{ fontSize: 11, fontWeight: isActive ? "700" : "400" }}>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Bottom Section */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          paddingBottom: 16,
          width: "100%",
        }}
      >
        {/* Membership Card */}
        <Link
          href="/agent/pricing"
          style={{
            width: 72,
            height: 52,
            borderRadius: 14,
            background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            gap: 2,
            textDecoration: "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <span style={{ fontSize: 11, color: "#fff" }}>✦</span>
            <span style={{ fontSize: 13, fontWeight: "bold", color: "#FFD700" }}>VIP</span>
          </div>
          <span style={{ fontSize: 11, fontWeight: "bold", color: "#fff" }}>开会员</span>
        </Link>

        {/* User Avatar + Logout */}
        <div style={{ position: "relative" }}>
          <div
            onClick={() => setShowUserMenu(v => !v)}
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: "#2a2a4a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              border: "1px solid rgba(255,255,255,0.1)",
            }}
          >
            <svg width="18" height="18" fill="rgba(255,255,255,0.5)" viewBox="0 0 24 24">
              <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v1h20v-1c0-3.3-6.7-5-10-5z" />
            </svg>
          </div>
          {showUserMenu && (
            <div
              style={{
                position: "fixed",
                bottom: 80,
                left: 95,
                background: "#1a1a2e",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 10,
                padding: "4px 0",
                zIndex: 200,
                minWidth: 120,
              }}
            >
              <button
                onClick={handleLogout}
                style={{
                  width: "100%",
                  padding: "9px 16px",
                  background: "none",
                  border: "none",
                  color: "#ff6b6b",
                  fontSize: 13,
                  textAlign: "left",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
                </svg>
                退出登录
              </button>
            </div>
          )}
        </div>

        {/* Compute Claim Badge */}
        <div
          onClick={() => showToast("活动即将上线，敬请期待")}
          style={{
            padding: "4px 8px",
            borderRadius: 999,
            background: "linear-gradient(135deg, #FF6EC7, #9B6BFF)",
            fontSize: 10,
            fontWeight: "700",
            color: "#fff",
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          领100算力
        </div>

        {/* 算力余额 + 充值入口 */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.1 }}>
            <span style={{ fontSize: 9, color: "rgba(255,255,255,0.4)" }}>算力</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>
              {balance === null ? "—" : balance}
            </span>
          </div>
          <button
            onClick={() => setShowTopUp(true)}
            style={{
              padding: "4px 12px",
              borderRadius: 999,
              background: "#6B4EFF",
              border: "none",
              fontSize: 11,
              fontWeight: 700,
              color: "#fff",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            充值
          </button>
        </div>

        {/* Feedback */}
        <a
          href="mailto:support@szyqai.com"
          style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", cursor: "pointer", textDecoration: "none" }}
        >
          反馈
        </a>

        {/* Bell */}
        <svg
          onClick={() => showToast("暂无新通知")}
          width="22" height="22" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.8" viewBox="0 0 24 24" style={{ cursor: "pointer" }}
        >
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>

        {/* API */}
        <span
          onClick={() => showToast("API功能即将开放")}
          style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", fontWeight: "500", cursor: "pointer" }}
        >
          API
        </span>

        {/* Hamburger */}
        <svg
          onClick={() => showToast("更多功能开发中")}
          width="20" height="20" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" viewBox="0 0 24 24" style={{ cursor: "pointer" }}
        >
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </div>

      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: 100,
            background: "#1a1a2e",
            border: "1px solid rgba(107,78,255,0.3)",
            borderRadius: 10,
            padding: "10px 16px",
            fontSize: 13,
            color: "#fff",
            zIndex: 300,
            boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
            pointerEvents: "none",
          }}
        >
          {toast}
        </div>
      )}

      {/* Customer Service QR Popup */}
      {showQR && (
        <div
          style={{
            position: "fixed",
            bottom: 80,
            left: 95,
            background: "#1a1a2e",
            borderRadius: 12,
            padding: 12,
            width: 160,
            border: "1px solid rgba(255,255,255,0.1)",
            zIndex: 100,
          }}
        >
          <button
            onClick={() => setShowQR(false)}
            style={{
              position: "absolute",
              top: 6,
              right: 6,
              background: "none",
              border: "none",
              color: "rgba(255,255,255,0.5)",
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            ×
          </button>
          <p style={{ fontSize: 11, color: "#fff", marginBottom: 8, lineHeight: 1.4 }}>
            新用户添加客服 领算力
          </p>
          <div
            style={{
              width: 130,
              height: 130,
              background: "#fff",
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 110,
                height: 110,
                background: "repeating-conic-gradient(#000 0% 25%, #fff 0% 50%) 0 0 / 6px 6px",
                borderRadius: 4,
              }}
            />
          </div>
        </div>
      )}
    </aside>
    <TopUpModal
      open={showTopUp}
      onClose={() => setShowTopUp(false)}
      onPaid={(b) => setBalance(b)}
    />
    </>
  );
}
