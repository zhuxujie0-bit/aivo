"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n, useTheme, type ThemeTokens } from "@/components/uiPrefs";

interface HamburgerMenuProps {
  onClose: () => void;
}

function MenuRow({
  tokens,
  icon,
  label,
  right,
  onClick,
}: {
  tokens: ThemeTokens;
  icon: React.ReactNode;
  label: string;
  right?: React.ReactNode;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 16px",
        fontSize: 13,
        color: hover ? tokens.text : tokens.textAlpha(0.75),
        background: hover ? tokens.textAlpha(0.05) : "transparent",
        cursor: "pointer",
      }}
    >
      <span
        style={{
          display: "flex",
          alignItems: "center",
          color: hover ? tokens.textAlpha(0.8) : tokens.textAlpha(0.5),
        }}
      >
        {icon}
      </span>
      <span style={{ flex: 1 }}>{label}</span>
      {right}
    </div>
  );
}

export default function HamburgerMenu({ onClose }: HamburgerMenuProps) {
  const { t, lang, setLang } = useI18n();
  const { mode, setMode, tokens } = useTheme();
  const router = useRouter();
  const [langOpen, setLangOpen] = useState(false);

  const goto = (path: string) => {
    router.push(path);
    onClose();
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isDark = mode === "dark";

  const moonIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
    </svg>
  );
  const sunIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
  const globeIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
    </svg>
  );
  const headsetIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M3 13v-2a9 9 0 0118 0v2" />
      <path d="M3 13a2 2 0 012-2h1a2 2 0 012 2v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3zM21 13a2 2 0 00-2-2h-1a2 2 0 00-2 2v3a2 2 0 002 2h1a2 2 0 002-2v-3z" />
    </svg>
  );
  const bookIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  );
  const docIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
    </svg>
  );
  const shieldIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
  const policyIcon = (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
    </svg>
  );

  return (
    <>
      {/* Full-screen invisible click-catcher */}
      <div style={{ position: "fixed", inset: 0, zIndex: 199 }} onClick={onClose} />

      <div
        style={{
          position: "fixed",
          bottom: 16,
          left: 95,
          background: tokens.card,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          borderRadius: 12,
          padding: "6px 0",
          minWidth: 208,
          zIndex: 200,
          boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
        }}
      >
        {/* 1. Theme toggle — label names the mode you switch TO */}
        <MenuRow
          tokens={tokens}
          icon={isDark ? moonIcon : sunIcon}
          label={isDark ? t("浅色模式", "Light Mode") : t("深色模式", "Dark Mode")}
          onClick={() => setMode(isDark ? "light" : "dark")}
        />

        {/* 2. Language */}
        <MenuRow
          tokens={tokens}
          icon={globeIcon}
          label={t("语言", "Language")}
          right={
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ fontSize: 12, color: tokens.textAlpha(0.4) }}>
                {lang === "zh" ? "中文" : "English"}
              </span>
              <svg
                width="8"
                height="8"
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
              { value: "zh", label: t("简体中文", "简体中文") },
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
                  padding: "8px 16px 8px 42px",
                  fontSize: 13,
                  fontWeight: active ? 600 : 400,
                  color: active ? tokens.accentSoft : tokens.textAlpha(0.6),
                  cursor: "pointer",
                }}
              >
                <span>{opt.label}</span>
                {active && <span style={{ color: tokens.accent, fontSize: 12 }}>✓</span>}
              </div>
            );
          })}

        {/* 3. Contact support — navigates to the support page (QR lives there) */}
        <MenuRow
          tokens={tokens}
          icon={headsetIcon}
          label={t("联系客服", "Contact Support")}
          onClick={() => goto("/agent/support")}
        />

        {/* 4. User guide */}
        <MenuRow
          tokens={tokens}
          icon={bookIcon}
          label={t("用户指南", "User Guide")}
          onClick={() => goto("/agent/guide")}
        />

        {/* 5. Terms of service */}
        <MenuRow
          tokens={tokens}
          icon={docIcon}
          label={t("用户协议", "Terms of Service")}
          onClick={() => goto("/agent/terms")}
        />

        {/* 6. Privacy policy */}
        <MenuRow
          tokens={tokens}
          icon={shieldIcon}
          label={t("隐私政策", "Privacy Policy")}
          onClick={() => goto("/agent/privacy")}
        />

        {/* 7. Content policy */}
        <MenuRow
          tokens={tokens}
          icon={policyIcon}
          label={t("内容政策", "Content Policy")}
          onClick={() => goto("/agent/aup")}
        />

        {/* Divider */}
        <div style={{ borderTop: `1px solid ${tokens.borderAlpha(0.06)}`, margin: "6px 0" }} />

        {/* ICP footer */}
        <div style={{ padding: "8px 16px 10px", fontSize: 10, color: tokens.textAlpha(0.25) }}>
          粤ICP备2023093796号-3
        </div>
      </div>
    </>
  );
}
