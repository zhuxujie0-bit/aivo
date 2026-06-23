"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n, useTheme, type ThemeTokens, type Lang } from "@/components/uiPrefs";
import { logout } from "@/lib/logout";

interface AccountModalProps {
  onClose: () => void;
}

// Shape returned by GET /api/account (.team/contracts/sms-accounts.md).
interface AccountUser {
  phone: string;
  credits: number;
  createdAt: string;
  nickname: string | null;
}

// 138****8888 — only mask a full 11-digit Chinese mobile; otherwise show as-is
// so we never render garbage if the backend ever pre-masks the number.
function maskPhone(phone: string): string {
  return /^\d{11}$/.test(phone) ? `${phone.slice(0, 3)}****${phone.slice(7)}` : phone;
}

function formatJoinDate(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return lang === "zh"
    ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
    : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

// 个人资料 / Account — popup that replaces the old /agent/account page.
// There is no real per-user accounts backend (auth is a shared access code),
// so anything user-specific is rendered honestly: placeholders with a
// "即将上线 / Coming soon" tag, never fabricated live data or fake-functional
// controls. Only 退出登录 is wired — it calls the shared logout() helper
// (POST logout → "/" → router.refresh()), same as Sidebar and LogoutPill.
export default function AccountModal({ onClose }: AccountModalProps) {
  const { t, lang } = useI18n();
  const { tokens, mode } = useTheme();
  const router = useRouter();

  // Real account data. null = no real account yet (access-code session / 401 /
  // still loading). `loaded` gates the honest "coming soon" placeholders so they
  // don't flash before the /api/account result lands.
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/account");
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.user) setAccount(data.user as AccountUser);
        }
        // 401 = access-code session (no real account) → keep placeholders.
        // 500/network → also fall back to placeholders, no error toast.
      } catch {
        // network failure — keep honest placeholders
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const isReal = !!account;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleLogout() {
    await logout(router);
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: tokens.overlay,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 500,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          position: "relative",
          width: "min(440px, 92vw)",
          maxHeight: "88dvh",
          overflowY: "auto",
          background: tokens.card,
          borderRadius: 16,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 18,
          boxShadow:
            mode === "light"
              ? "0 12px 40px rgba(26,26,46,0.18)"
              : "0 12px 40px rgba(0,0,0,0.6)",
        }}
      >
        {/* Close */}
        <button
          onClick={onClose}
          aria-label={t("关闭", "Close")}
          style={{
            position: "absolute",
            top: 12,
            right: 14,
            background: "none",
            border: "none",
            color: tokens.textAlpha(0.5),
            cursor: "pointer",
            fontSize: 18,
            lineHeight: 1,
          }}
        >
          ×
        </button>

        {/* (a) Profile header */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, paddingRight: 20 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: tokens.border,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              border: `1px solid ${tokens.borderAlpha(0.1)}`,
            }}
          >
            <svg width="28" height="28" fill={tokens.textAlpha(0.5)} viewBox="0 0 24 24">
              <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v1h20v-1c0-3.3-6.7-5-10-5z" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: tokens.text, marginBottom: 4 }}>
              {account?.nickname || t("ENGINTEL 用户", "ENGINTEL User")}
            </div>
            <div style={{ fontSize: 13, color: tokens.textAlpha(0.5) }}>
              {isReal ? maskPhone(account!.phone) : t("已登录", "Signed in")}
            </div>
          </div>
        </div>

        {/* (b) 算力 / Credits */}
        <Section title={t("算力", "Credits")} tokens={tokens}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 700, color: isReal ? tokens.text : tokens.textAlpha(0.4) }}>
                {isReal ? account!.credits : "—"}
              </span>
              <span style={{ fontSize: 12, color: tokens.textAlpha(0.45) }}>
                {t("剩余算力", "remaining credits")}
              </span>
            </div>
            {loaded && !isReal && <ComingSoonTag t={t} tokens={tokens} />}
          </div>
        </Section>

        {/* (c) 账户信息 / Account info */}
        <Section title={t("账户信息", "Account info")} tokens={tokens}>
          <InfoRow
            tokens={tokens}
            label={t("账户类型", "Account type")}
            value={
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 12, color: tokens.accentSoft }}>✦</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: tokens.text }}>
                  {t("免费版", "Free")}
                </span>
              </span>
            }
          />
          <Divider tokens={tokens} />
          <InfoRow
            tokens={tokens}
            label={t("登录方式", "Sign-in method")}
            value={
              <span style={{ fontSize: 14, color: tokens.textAlpha(0.7) }}>
                {isReal ? t("手机号", "Phone number") : t("访问码", "Access code")}
              </span>
            }
          />
          {isReal && (
            <>
              <Divider tokens={tokens} />
              <InfoRow
                tokens={tokens}
                label={t("注册时间", "Joined")}
                value={
                  <span style={{ fontSize: 14, color: tokens.textAlpha(0.7) }}>
                    {formatJoinDate(account!.createdAt, lang)}
                  </span>
                }
              />
            </>
          )}
        </Section>

        {/* (d) 密码重置 + 短信绑定 — coming soon, intentionally non-functional */}
        <Section title={t("安全设置", "Security")} tokens={tokens}>
          <DisabledRow
            tokens={tokens}
            label={t("密码重置", "Password reset")}
            t={t}
          />
          <Divider tokens={tokens} />
          <DisabledRow
            tokens={tokens}
            label={t("短信绑定", "SMS binding")}
            t={t}
          />
        </Section>

        {/* (e) 退出登录 — functional */}
        <button
          onClick={handleLogout}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            width: "100%",
            padding: "11px 18px",
            borderRadius: 999,
            background: "transparent",
            border: `1px solid ${tokens.danger}`,
            color: tokens.danger,
            fontSize: 14,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
          }}
        >
          <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          {t("退出登录", "Log Out")}
        </button>
      </div>
    </div>
  );
}

function Section({
  title,
  tokens,
  children,
}: {
  title: string;
  tokens: ThemeTokens;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: tokens.textAlpha(0.62),
          letterSpacing: 0.3,
          marginBottom: 8,
        }}
      >
        {title}
      </div>
      <div
        style={{
          background: tokens.inset,
          border: `1px solid ${tokens.borderAlpha(0.08)}`,
          borderRadius: 12,
          padding: "12px 14px",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function InfoRow({
  tokens,
  label,
  value,
}: {
  tokens: ThemeTokens;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        minHeight: 24,
      }}
    >
      <span style={{ fontSize: 13, color: tokens.textAlpha(0.6) }}>{label}</span>
      {value}
    </div>
  );
}

function DisabledRow({
  tokens,
  label,
  t,
}: {
  tokens: ThemeTokens;
  label: string;
  t: (zh: string, en: string) => string;
}) {
  return (
    <div
      aria-disabled
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        minHeight: 24,
        opacity: 0.7,
        cursor: "not-allowed",
      }}
    >
      <span style={{ fontSize: 13, color: tokens.textAlpha(0.6) }}>{label}</span>
      <ComingSoonTag t={t} tokens={tokens} />
    </div>
  );
}

function ComingSoonTag({
  t,
  tokens,
}: {
  t: (zh: string, en: string) => string;
  tokens: ThemeTokens;
}) {
  return (
    <span
      style={{
        flexShrink: 0,
        fontSize: 11,
        fontWeight: 600,
        color: tokens.accentSoft,
        background: "rgba(var(--et-accent-rgb),0.12)",
        border: "1px solid rgba(var(--et-accent-rgb),0.25)",
        borderRadius: 999,
        padding: "3px 10px",
        whiteSpace: "nowrap",
      }}
    >
      {t("即将上线", "Coming soon")}
    </span>
  );
}

function Divider({ tokens }: { tokens: ThemeTokens }) {
  return (
    <div
      style={{
        borderTop: `1px solid ${tokens.borderAlpha(0.06)}`,
        margin: "10px 0",
      }}
    />
  );
}
