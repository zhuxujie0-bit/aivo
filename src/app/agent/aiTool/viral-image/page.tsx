"use client";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
export default function Page() {
  const { t } = useI18n();
  const { tokens } = useTheme();
  return (
    <div className="ai-tool-surface" style={{ minHeight: "100vh", background: tokens.bg, fontFamily: "'Noto Sans SC', sans-serif" }}>
      <div style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`, padding: "14px 24px", display: "flex", alignItems: "center", gap: 16 }}>
        <Link href="/agent/aiTool" style={{ display: "flex", alignItems: "center", gap: 6, color: tokens.textAlpha(0.45), textDecoration: "none", fontSize: 13 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
          {t("全部工具", "All Tools")}
        </Link>
        <span style={{ color: tokens.textAlpha(0.15) }}>·</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: tokens.text }}>{t("爆款图片复刻", "Viral Image Recreate")}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "calc(100vh - 57px)", textAlign: "center" }}>
        <div style={{ width: 72, height: 72, borderRadius: "50%", background: "var(--et-accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
          <svg width="32" height="32" fill="none" stroke="#6366f1" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
        </div>
        <p style={{ fontSize: 18, fontWeight: 700, color: tokens.text, marginBottom: 8 }}>{t("即将上线", "Coming Soon")}</p>
        <p style={{ fontSize: 13, color: tokens.textAlpha(0.35), maxWidth: 280 }}>{t("爆款图片复刻功能正在开发中，敬请期待", "Viral Image Recreate is under development — stay tuned")}</p>
      </div>
    </div>
  );
}
