"use client";

import { useRouter } from "next/navigation";
import { useI18n, useTheme } from "@/components/uiPrefs";

// Shared layout for the static content pages (用户指南 / 用户协议 / 隐私政策).
// Centered readable column, themed via tokens so it reads correctly in both
// dark and light mode. Back affordance returns to the previous page, falling
// back to 我的资产 on a direct load with no history.

export function DocPage({
  title,
  subtitle,
  draftNote,
  backHref = "/agent/asset",
  children,
}: {
  title: string;
  subtitle?: string;
  /** When set, renders the purple "pending legal review" draft banner. */
  draftNote?: string;
  /** Where the back button lands on a direct load with no history.
   *  Defaults to the in-app 我的资产; public pages pass "/" so a logged-out
   *  visitor returns to the homepage instead of the login wall. */
  backHref?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const router = useRouter();
  const { t } = useI18n();
  const { tokens } = useTheme();

  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(backHref);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: tokens.bg, padding: "28px 20px 72px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        {/* Back affordance */}
        <button
          onClick={goBack}
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.color = tokens.text)}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.color = tokens.textAlpha(0.6))}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "none",
            border: "none",
            padding: 0,
            color: tokens.textAlpha(0.6),
            fontSize: 13,
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
            transition: "color 0.15s ease",
          }}
        >
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          {t("返回", "Back")}
        </button>

        {/* Title */}
        <h1 style={{ fontSize: 26, fontWeight: 700, color: tokens.text, marginTop: 18, lineHeight: 1.3 }}>
          {title}
        </h1>
        {subtitle && (
          <p style={{ fontSize: 14, color: tokens.textAlpha(0.5), marginTop: 8, lineHeight: 1.6 }}>
            {subtitle}
          </p>
        )}

        {/* Draft banner (purple — palette has no warning yellow) */}
        {draftNote && (
          <div
            style={{
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
              background: "rgba(var(--et-accent-rgb),0.10)",
              border: "1px solid rgba(var(--et-accent-rgb),0.30)",
              borderRadius: 10,
              padding: "12px 14px",
              marginTop: 20,
            }}
          >
            <svg
              width="18"
              height="18"
              fill="none"
              stroke={tokens.accentSoft}
              strokeWidth="2"
              viewBox="0 0 24 24"
              style={{ flexShrink: 0, marginTop: 1 }}
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span style={{ fontSize: 13, color: tokens.accentSoft, lineHeight: 1.55 }}>{draftNote}</span>
          </div>
        )}

        {/* Body */}
        <div style={{ marginTop: 28 }}>{children}</div>
      </div>
    </div>
  );
}

// One content section: heading + optional intro paragraph + optional numbered steps.
export function DocSection({
  heading,
  body,
  steps,
}: {
  heading: string;
  body?: string;
  steps?: string[];
}): React.JSX.Element {
  const { tokens } = useTheme();
  return (
    <section style={{ marginBottom: 30 }}>
      <h2 style={{ fontSize: 17, fontWeight: 600, color: tokens.text, marginBottom: 10, lineHeight: 1.4 }}>
        {heading}
      </h2>
      {body && (
        <p
          style={{
            fontSize: 14,
            lineHeight: 1.75,
            color: tokens.textAlpha(0.72),
            wordBreak: "break-word",
            overflowWrap: "anywhere",
          }}
        >
          {body}
        </p>
      )}
      {steps && steps.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 9, marginTop: body ? 12 : 0 }}>
          {steps.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <span
                style={{
                  flexShrink: 0,
                  width: 22,
                  height: 22,
                  borderRadius: 999,
                  background: "rgba(var(--et-accent-rgb),0.15)",
                  color: tokens.accentSoft,
                  fontSize: 12,
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {i + 1}
              </span>
              <span
                style={{
                  fontSize: 14,
                  lineHeight: 1.65,
                  color: tokens.textAlpha(0.72),
                  paddingTop: 1,
                  wordBreak: "break-word",
                  overflowWrap: "anywhere",
                }}
              >
                {s}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
