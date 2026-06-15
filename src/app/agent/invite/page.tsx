"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

const INVITE_URL = "https://www.szyqai.com/#/login?inviteCode=SZYQAI8";
const QR_URL = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(INVITE_URL)}`;
const QR_DOWNLOAD_URL = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(INVITE_URL)}`;

export default function InvitePage() {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const padX = isMobile ? 16 : 32;

  const handleCopy = (type: "link" | "code") => {
    const text = type === "link" ? INVITE_URL : "SZYQAI8";
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  };

  async function handleDownloadQR() {
    try {
      const res = await fetch(QR_DOWNLOAD_URL);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "invite-qr.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      window.open(QR_DOWNLOAD_URL, "_blank");
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: tokens.bg, padding: "0 0 80px", overflowX: "hidden" }}>
      {/* Top Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: `16px ${padX}px`,
          borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`,
        }}
      >
        <Link href="/agent/inspiration" style={{ textDecoration: "none" }}>
          <button
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 16px",
              minHeight: 44,
              background: tokens.card,
              border: `1px solid ${tokens.borderAlpha(0.1)}`,
              borderRadius: 999,
              color: tokens.textAlpha(0.7),
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            {t("← 返回", "← Back")}
          </button>
        </Link>
      </div>

      {/* Hero */}
      <div
        style={{
          textAlign: "center",
          padding: `${isMobile ? 36 : 48}px ${padX}px 32px`,
          background: "radial-gradient(ellipse at 50% 0%, rgba(107,78,255,0.15) 0%, transparent 60%)",
        }}
      >
        <div
          style={{
            width: 80,
            height: 80,
            borderRadius: "50%",
            background: "radial-gradient(circle, rgba(255,255,255,0.9) 20%, rgba(107,78,255,0.4) 100%)",
            margin: "0 auto 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 40px rgba(107,78,255,0.4), 0 0 80px rgba(107,78,255,0.2)",
          }}
        >
          <span style={{ fontSize: 36 }}>✦</span>
        </div>
        <h1 style={{ fontSize: isMobile ? 30 : 40, fontWeight: "900", color: tokens.text, marginBottom: 10 }}>{t("邀请有礼", "Invite & Earn")}</h1>
        <p style={{ fontSize: 15, color: tokens.textAlpha(0.55) }}>{t("邀请好友，一起分享更多算力", "Invite friends and share more compute together")}</p>

        {/* Rules Banner */}
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 16, padding: "8px 16px", background: tokens.textAlpha(0.05), borderRadius: 999, border: `1px solid ${tokens.borderAlpha(0.08)}` }}>
          <button style={{ background: tokens.card, border: "none", color: tokens.text, fontSize: 12, cursor: "pointer", padding: "2px 8px", borderRadius: 999 }}>
            {t("活动规则", "Rules")}
          </button>
          <span style={{ fontSize: 12, color: "#FFB347" }}>{t("仅套餐用户享有邀请推荐权益", "Referral rewards are exclusive to plan subscribers")}</span>
        </div>
      </div>

      {/* Reward Cards */}
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 16, padding: `0 ${padX}px 32px`, justifyContent: "center" }}>
        <div
          style={{
            flex: 1,
            maxWidth: 580,
            borderRadius: 16,
            background: "linear-gradient(135deg, #2d1a7a, #1a0a50)",
            border: "1px solid rgba(107,78,255,0.2)",
            padding: "24px 28px",
          }}
        >
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 8 }}>{t("邀请的好友成为个人版会员", "When your invited friend becomes a personal member")}</p>
          <p style={{ fontSize: 22, fontWeight: "700", color: "#fff" }}>
            {t("可获套餐", "Get a")} <span style={{ color: "#9B6BFF" }}>15%</span> {t("算力赠送", "compute bonus")}
          </p>
        </div>
        <div
          style={{
            flex: 1,
            maxWidth: 580,
            borderRadius: 16,
            background: "linear-gradient(135deg, #0a3a4a, #0a2a4a)",
            border: "1px solid rgba(95,223,223,0.15)",
            padding: "24px 28px",
          }}
        >
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 8 }}>{t("好友获得套餐", "Your friend gets")}</p>
          <p style={{ fontSize: 22, fontWeight: "700", color: "#fff" }}>
            <span style={{ color: "#5FDFDF" }}>10%</span> {t("额外算力", "extra compute")}
          </p>
        </div>
      </div>

      {/* Invite Links */}
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 16, padding: `0 ${padX}px 32px`, justifyContent: "center", alignItems: isMobile ? "stretch" : "flex-start" }}>
        {/* My Invite Link */}
        <div
          style={{
            flex: 1,
            maxWidth: 580,
            background: tokens.card,
            borderRadius: 16,
            padding: 24,
            border: `1px solid ${tokens.borderAlpha(0.06)}`,
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: "600", color: tokens.text, marginBottom: 16 }}>{t("我的邀请链接", "My Invite Link")}</h3>

          <div style={{ marginBottom: 12 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("邀请链接", "Invite link")}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                readOnly
                value={INVITE_URL}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  minHeight: 44,
                  background: tokens.bg,
                  border: `1px solid ${tokens.borderAlpha(0.08)}`,
                  borderRadius: 8,
                  color: tokens.textAlpha(0.6),
                  fontSize: 12,
                  outline: "none",
                }}
              />
              <button
                onClick={() => handleCopy("link")}
                style={{
                  padding: "8px 16px",
                  minHeight: 44,
                  borderRadius: 999,
                  background: copied === "link" ? tokens.accent : tokens.border,
                  border: `1px solid ${tokens.borderAlpha(0.1)}`,
                  color: copied === "link" ? "#fff" : tokens.text,
                  fontSize: 12,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "background 0.2s",
                }}
              >
                {copied === "link" ? t("已复制 ✓", "Copied ✓") : t("复制链接", "Copy link")}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("邀请码", "Invite code")}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                readOnly
                value="SZYQAI8"
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  minHeight: 44,
                  background: tokens.bg,
                  border: `1px solid ${tokens.borderAlpha(0.08)}`,
                  borderRadius: 8,
                  color: tokens.textAlpha(0.6),
                  fontSize: 13,
                  fontWeight: "700",
                  letterSpacing: 2,
                  outline: "none",
                }}
              />
              <button
                onClick={() => handleCopy("code")}
                style={{
                  padding: "8px 16px",
                  minHeight: 44,
                  borderRadius: 999,
                  background: copied === "code" ? tokens.accent : tokens.border,
                  border: `1px solid ${tokens.borderAlpha(0.1)}`,
                  color: copied === "code" ? "#fff" : tokens.text,
                  fontSize: 12,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "background 0.2s",
                }}
              >
                {copied === "code" ? t("已复制 ✓", "Copied ✓") : t("复制邀请码", "Copy code")}
              </button>
            </div>
          </div>

          <p style={{ fontSize: 12, color: tokens.textAlpha(0.3), lineHeight: 1.6 }}>
            {t("分享链接给好友，好友注册后你们都能获得奖励", "Share the link with friends — you both earn rewards after they sign up")}
          </p>
        </div>

        {/* QR Code */}
        <div
          style={{
            width: isMobile ? "auto" : 240,
            flexShrink: 0,
            background: tokens.card,
            borderRadius: 16,
            padding: 24,
            border: `1px solid ${tokens.borderAlpha(0.06)}`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: "600", color: tokens.text }}>{t("专属邀请二维码", "Your Invite QR Code")}</h3>
          <div
            style={{
              width: 150,
              height: 150,
              background: "#fff",
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 6,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={QR_URL}
              alt={t("邀请二维码", "Invite QR code")}
              width={138}
              height={138}
              style={{ display: "block", borderRadius: 2 }}
            />
          </div>
          <button
            onClick={handleDownloadQR}
            style={{
              width: "100%",
              padding: "10px 0",
              minHeight: 44,
              borderRadius: 999,
              background: tokens.border,
              border: `1px solid ${tokens.borderAlpha(0.1)}`,
              color: tokens.text,
              fontSize: 13,
              cursor: "pointer",
              fontWeight: "500",
            }}
          >
            {t("下载二维码", "Download QR")}
          </button>
        </div>
      </div>

      {/* Progress Section */}
      <div style={{ padding: `0 ${padX}px 32px` }}>
        <div
          style={{
            background: tokens.card,
            borderRadius: 16,
            padding: isMobile ? "24px 20px" : "24px 32px",
            border: `1px solid ${tokens.borderAlpha(0.06)}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
            <span>⏳</span>
            <span style={{ fontSize: 15, fontWeight: "600", color: tokens.text }}>{t("我的邀请进度", "My Invite Progress")}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: isMobile ? 48 : 80 }}>
            {[{ num: "0", label: t("已获算力", "Compute earned") }, { num: "0", label: t("邀请好友数量", "Friends invited") }].map((stat) => (
              <div key={stat.label} style={{ textAlign: "center" }}>
                <p style={{ fontSize: isMobile ? 40 : 48, fontWeight: "900", color: tokens.text, lineHeight: 1, marginBottom: 6 }}>{stat.num}</p>
                <p style={{ fontSize: 13, color: tokens.textAlpha(0.45) }}>{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Steps Section */}
      <div style={{ padding: `0 ${padX}px` }}>
        <div
          style={{
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            alignItems: "center",
            gap: 0,
            justifyContent: "center",
          }}
        >
          {[
            { step: "Step.1", title: t("邀请好友", "Invite friends"), icon: "❤", desc: t("分享邀请链接给好友", "Share your invite link with friends") },
            { step: "Step.2", title: t("好友首次注册并付费", "Friend signs up & subscribes"), icon: "😊", desc: t("好友完成注册并升为个人版会员", "Your friend registers and upgrades to a personal plan") },
            { step: "Step.3", title: t("双方获得奖励", "Both get rewards"), icon: "🎁", desc: t("你和好友都获得算力奖励", "You and your friend both receive compute rewards") },
          ].map((s, i) => (
            <div key={s.step} style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "center", width: isMobile ? "100%" : "auto" }}>
              <div
                style={{
                  width: isMobile ? "100%" : 220,
                  background: tokens.card,
                  borderRadius: 12,
                  padding: "20px 16px",
                  border: `1px solid ${tokens.borderAlpha(0.06)}`,
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12, color: tokens.accent, fontWeight: "700" }}>{s.step}</span>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    background: "rgba(107,78,255,0.15)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                  }}
                >
                  {s.icon}
                </div>
                <p style={{ fontSize: 13, fontWeight: "700", color: tokens.text }}>{s.title}</p>
                <p style={{ fontSize: 12, color: tokens.textAlpha(0.45), lineHeight: 1.5 }}>{s.desc}</p>
              </div>
              {i < 2 && (
                <span style={{ margin: isMobile ? "8px 0" : "0 8px", color: tokens.textAlpha(0.2), fontSize: 18 }}>{isMobile ? "↓" : "→"}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
