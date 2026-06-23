"use client";

import { useI18n, useTheme } from "@/components/uiPrefs";

// 通知 / Notifications — there is no notification backend yet, so this ships
// as a clean empty state. The page is structured so a future feed can slot in:
// populate the `notifications` array and the list branch renders rows; an empty
// array falls through to the centered empty state. Theme-aware + mobile-safe.

interface NotificationItem {
  id: string;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  createdAt: string; // ISO
  read: boolean;
}

export default function NotificationsPage(): React.JSX.Element {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();

  // No backend yet — ships empty. Future: hydrate from an API/store.
  const notifications: NotificationItem[] = [];

  return (
    <div style={{ minHeight: "100vh", background: tokens.bg, padding: "32px 20px 64px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: tokens.text, marginBottom: 28 }}>
          {t("通知", "Notifications")}
        </h1>

        {notifications.length === 0 ? (
          /* Empty state */
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              paddingTop: 96,
              gap: 16,
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: 88,
                height: 88,
                borderRadius: "50%",
                background: tokens.inset,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: `1px solid ${tokens.borderAlpha(0.08)}`,
              }}
            >
              <svg
                width="40"
                height="40"
                fill="none"
                stroke={tokens.textAlpha(0.4)}
                strokeWidth="1.6"
                viewBox="0 0 24 24"
              >
                <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 01-3.46 0" />
              </svg>
            </div>
            <div style={{ fontSize: 16, fontWeight: 600, color: tokens.textAlpha(0.7) }}>
              {t("暂无新通知", "No new notifications")}
            </div>
            <div style={{ fontSize: 13, color: tokens.textAlpha(0.45), maxWidth: 320, lineHeight: 1.6 }}>
              {t(
                "有新的活动、更新或系统消息时，会在这里显示。",
                "New activity, updates and system messages will appear here."
              )}
            </div>
          </div>
        ) : (
          /* Future list — rendered when notifications exist */
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {notifications.map((n) => (
              <div
                key={n.id}
                style={{
                  background: tokens.card,
                  border: `1px solid ${n.read ? tokens.borderAlpha(0.1) : "var(--et-accent-soft)"}`,
                  borderRadius: 14,
                  padding: 16,
                  boxShadow:
                    mode === "light"
                      ? "0 4px 16px rgba(26,26,46,0.06)"
                      : "0 4px 16px rgba(0,0,0,0.25)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  {!n.read && (
                    <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--et-accent)", flexShrink: 0 }} />
                  )}
                  <div style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>
                    {t(n.titleZh, n.titleEn)}
                  </div>
                  <span style={{ marginLeft: "auto", fontSize: 11, color: tokens.textAlpha(0.4) }}>
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: tokens.textAlpha(0.62), lineHeight: 1.6 }}>
                  {t(n.bodyZh, n.bodyEn)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
