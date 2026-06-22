"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n, useTheme, type ThemeTokens } from "@/components/uiPrefs";
import { logout } from "@/lib/logout";

interface MobileMoreSheetProps {
  onClose: () => void;
  /** Open the shared Account modal. */
  onAccount: () => void;
  /** Open the shared Feedback modal. */
  onFeedback: () => void;
}

// 我的 / More — mobile bottom sheet. The mobile bottom-nav has no hamburger /
// bell / avatar, so this sheet is the ONLY way to reach account, notifications,
// feedback, support, theme and language on a phone. Sidebar-owned surface.
function SheetRow({
  tokens,
  icon,
  label,
  right,
  onClick,
  danger,
}: {
  tokens: ThemeTokens;
  icon: React.ReactNode;
  label: string;
  right?: React.ReactNode;
  onClick: () => void;
  /** Render in the danger color (used by 退出登录), matching the desktop logout. */
  danger?: boolean;
}) {
  return (
    <div
      onClick={onClick}
      role="button"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "15px 20px",
        fontSize: 15,
        color: danger ? tokens.danger : tokens.textAlpha(0.85),
        cursor: "pointer",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", color: danger ? tokens.danger : tokens.textAlpha(0.55) }}>
        {icon}
      </span>
      <span style={{ flex: 1 }}>{label}</span>
      {right}
    </div>
  );
}

export default function MobileMoreSheet({ onClose, onAccount, onFeedback }: MobileMoreSheetProps) {
  const { t, lang, setLang } = useI18n();
  const { mode, setMode, tokens } = useTheme();
  const router = useRouter();
  const [langOpen, setLangOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isDark = mode === "dark";

  const goto = (path: string) => {
    router.push(path);
    onClose();
  };

  const userIcon = (
    <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v1h20v-1c0-3.3-6.7-5-10-5z" />
    </svg>
  );
  const bellIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
  const chatIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
    </svg>
  );
  const headsetIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M3 13v-2a9 9 0 0118 0v2" />
      <path d="M3 13a2 2 0 012-2h1a2 2 0 012 2v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3zM21 13a2 2 0 00-2-2h-1a2 2 0 00-2 2v3a2 2 0 002 2h1a2 2 0 002-2v-3z" />
    </svg>
  );
  const moonIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
    </svg>
  );
  const sunIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
  const globeIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
    </svg>
  );
  const bookIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  );
  const docIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
    </svg>
  );
  const shieldIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
  const policyIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
    </svg>
  );
  // 退出登录 — same door/arrow icon as the desktop Sidebar/AccountModal logout.
  const logoutIcon = (
    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  );

  const divider = (
    <div style={{ borderTop: `1px solid ${tokens.borderAlpha(0.06)}`, margin: "0 20px" }} />
  );

  return (
    <>
      {/* Overlay */}
      <div
        onClick={onClose}
        style={{ position: "fixed", inset: 0, background: tokens.overlay, zIndex: 400 }}
      />

      {/* Sheet */}
      <div
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          background: tokens.card,
          borderTopLeftRadius: 18,
          borderTopRightRadius: 18,
          borderTop: `1px solid ${tokens.borderAlpha(0.1)}`,
          paddingBottom: "calc(16px + env(safe-area-inset-bottom))",
          zIndex: 401,
          maxHeight: "80dvh",
          overflowY: "auto",
          overscrollBehavior: "contain",
          animation: "sheetUp 0.22s ease",
          boxShadow:
            mode === "light"
              ? "0 -8px 32px rgba(26,26,46,0.16)"
              : "0 -8px 32px rgba(0,0,0,0.55)",
        }}
      >
        {/* Grabber + header */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "10px 0 4px" }}>
          <div style={{ width: 40, height: 4, borderRadius: 999, background: tokens.borderAlpha(0.18) }} />
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 20px 12px",
          }}
        >
          <span style={{ fontSize: 16, fontWeight: 700, color: tokens.text }}>{t("我的", "More")}</span>
          <button
            onClick={onClose}
            aria-label={t("关闭", "Close")}
            style={{
              background: "none",
              border: "none",
              color: tokens.textAlpha(0.5),
              cursor: "pointer",
              fontSize: 20,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        {divider}

        <SheetRow
          tokens={tokens}
          icon={userIcon}
          label={t("个人资料", "Account")}
          onClick={() => {
            onClose();
            onAccount();
          }}
        />
        <SheetRow
          tokens={tokens}
          icon={bellIcon}
          label={t("通知", "Notifications")}
          onClick={() => goto("/agent/notifications")}
        />
        <SheetRow
          tokens={tokens}
          icon={chatIcon}
          label={t("反馈", "Feedback")}
          onClick={() => {
            onClose();
            onFeedback();
          }}
        />
        <SheetRow
          tokens={tokens}
          icon={headsetIcon}
          label={t("联系客服", "Contact Support")}
          onClick={() => goto("/agent/support")}
        />

        {divider}

        {/* Theme toggle — label names the mode you switch TO */}
        <SheetRow
          tokens={tokens}
          icon={isDark ? moonIcon : sunIcon}
          label={isDark ? t("浅色模式", "Light Mode") : t("深色模式", "Dark Mode")}
          onClick={() => setMode(isDark ? "light" : "dark")}
        />

        {/* Language */}
        <SheetRow
          tokens={tokens}
          icon={globeIcon}
          label={t("语言", "Language")}
          right={
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 13, color: tokens.textAlpha(0.45) }}>
                {lang === "zh" ? "中文" : "English"}
              </span>
              <svg
                width="9"
                height="9"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                style={{
                  color: tokens.textAlpha(0.4),
                  transform: langOpen ? "rotate(90deg)" : "none",
                  transition: "transform 0.14s ease",
                }}
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </span>
          }
          onClick={() => setLangOpen((v) => !v)}
        />
        {langOpen &&
          (
            [
              { value: "zh", label: "简体中文" },
              { value: "en", label: "English" },
            ] as const
          ).map((opt) => {
            const active = lang === opt.value;
            return (
              <div
                key={opt.value}
                onClick={() => setLang(opt.value)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 20px 12px 54px",
                  fontSize: 15,
                  fontWeight: active ? 600 : 400,
                  color: active ? tokens.accentSoft : tokens.textAlpha(0.6),
                  cursor: "pointer",
                }}
              >
                <span>{opt.label}</span>
                {active && <span style={{ color: tokens.accent, fontSize: 14 }}>✓</span>}
              </div>
            );
          })}

        {divider}

        {/* Legal / compliance — mirrors the desktop hamburger so these pages and
            the ICP filing number are reachable on a phone (China requirement). */}
        <SheetRow
          tokens={tokens}
          icon={bookIcon}
          label={t("用户指南", "User Guide")}
          onClick={() => goto("/agent/guide")}
        />
        <SheetRow
          tokens={tokens}
          icon={docIcon}
          label={t("用户协议", "Terms of Service")}
          onClick={() => goto("/agent/terms")}
        />
        <SheetRow
          tokens={tokens}
          icon={shieldIcon}
          label={t("隐私政策", "Privacy Policy")}
          onClick={() => goto("/agent/privacy")}
        />
        <SheetRow
          tokens={tokens}
          icon={policyIcon}
          label={t("内容政策", "Content Policy")}
          onClick={() => goto("/agent/aup")}
        />

        {divider}

        {/* 退出登录 — wired to the shared logout() helper（与桌面侧栏/账户弹窗一致）：
            POST /api/auth/logout → 跳回首页并刷新，清掉已登录的客户端缓存。 */}
        <SheetRow
          tokens={tokens}
          danger
          icon={logoutIcon}
          label={t("退出登录", "Log Out")}
          onClick={() => {
            onClose();
            logout(router);
          }}
        />

        {/* ICP filing — must be publicly visible on a China-facing site */}
        <div style={{ padding: "12px 20px 4px", fontSize: 11, color: tokens.textAlpha(0.3), textAlign: "center" }}>
          浙ICP备2026039734号-2
        </div>
      </div>
    </>
  );
}
