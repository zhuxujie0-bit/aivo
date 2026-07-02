"use client";

import Link from "next/link";
import { useState, useEffect, type CSSProperties } from "react";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

// 邀请链接基址：登录页 + ?inviteCode=（LoginModal 会从该 query 预填邀请码）。
const buildInviteUrl = (code: string) =>
  `https://www.szyqai.com/login?inviteCode=${encodeURIComponent(code)}`;
const buildQrUrl = (url: string, size: number) =>
  `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(url)}`;

export interface InviteInitialData {
  code: string;
  invitedCount: number;
  cashPendingFen: number;
  cashAvailableFen: number;
}

export default function InviteClientPage({ initialData }: { initialData?: InviteInitialData | null }) {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  // 真实邀请数据（来自 /api/referrals/me）。加载前用占位，避免闪现假值。
  const [code, setCode] = useState(initialData?.code ?? "");
  const [invitedCount, setInvitedCount] = useState(initialData?.invitedCount ?? 0);
  const [cashPendingFen, setCashPendingFen] = useState(initialData?.cashPendingFen ?? 0);
  const [cashAvailableFen, setCashAvailableFen] = useState(initialData?.cashAvailableFen ?? 0);
  const [loaded, setLoaded] = useState(Boolean(initialData?.code));
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const padX = isMobile ? 16 : 32;
  const isLight = mode === "light";

  /* Light-mode button styling (dark mode keeps its original look untouched).
     Primary = brand-purple solid; secondary = clean white with a crisp border.
     Hover/focus handled inline so the whole page stays in the inline-style
     convention (no new deps, no globals). Brand purple #6B4EFF only. */
  const PURPLE = "#6B4EFF";
  const primaryBtn: CSSProperties = isLight
    ? {
        background: PURPLE,
        border: "1px solid #6B4EFF",
        color: "#fff",
        boxShadow: "0 4px 14px rgba(107,78,255,0.28)",
      }
    : {
        background: tokens.border,
        border: `1px solid ${tokens.borderAlpha(0.1)}`,
        color: tokens.text,
      };
  const secondaryBtn: CSSProperties = isLight
    ? {
        background: "#ffffff",
        border: "1px solid rgba(20,21,26,0.16)",
        color: "#14151a",
        boxShadow: "0 1px 2px rgba(20,21,26,0.04)",
      }
    : {
        background: tokens.border,
        border: `1px solid ${tokens.borderAlpha(0.1)}`,
        color: tokens.text,
      };
  const copiedBtn: CSSProperties = {
    background: tokens.accent,
    border: `1px solid ${isLight ? "transparent" : tokens.borderAlpha(0.1)}`,
    color: "#fff",
    boxShadow: isLight ? "0 4px 14px rgba(107,78,255,0.28)" : "none",
  };
  // Card hairline: clearly visible in light (was a near-invisible 0.06 alpha);
  // dark keeps its exact original 0.06 value.
  const cardBorder = isLight ? "rgba(20,21,26,0.12)" : tokens.borderAlpha(0.06);
  const cardShadow = isLight ? "0 6px 22px rgba(20,21,26,0.06)" : "none";

  // 拉取当前用户真实邀请码 + 统计。失败/未登录 → 保持占位（fail-soft，不报错）。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/referrals/me", {
          credentials: "include",
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (typeof data.code === "string") setCode(data.code);
        setInvitedCount(Number(data.invitedCount) || 0);
        setCashPendingFen(Number(data.cashPendingFen) || 0);
        setCashAvailableFen(Number(data.cashAvailableFen) || 0);
      } catch {
        /* 网络异常：保持占位 */
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const inviteUrl = code ? buildInviteUrl(code) : "";
  const qrUrl = inviteUrl ? buildQrUrl(inviteUrl, 150) : "";
  const qrDownloadUrl = inviteUrl ? buildQrUrl(inviteUrl, 300) : "";
  const formatCash = (fen: number) => `¥${(Math.max(0, fen) / 100).toFixed(2)}`;

  const handleCopy = (type: "link" | "code") => {
    const text = type === "link" ? inviteUrl : code;
    if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  };

  async function handleDownloadQR() {
    if (!qrDownloadUrl) return;
    try {
      const res = await fetch(qrDownloadUrl);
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
      window.open(qrDownloadUrl, "_blank");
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
          background: "radial-gradient(ellipse at 50% 0%, var(--et-accent-glow) 0%, transparent 60%)",
        }}
      >
        <div
          style={{
            width: 80,
            height: 80,
            borderRadius: "50%",
            background: isLight
              ? "radial-gradient(circle, #ffffff 0%, #ffffff 28%, rgba(107,78,255,0.58) 58%, #6B4EFF 100%)"
              : "radial-gradient(circle, #f7f9ff 0%, #eef2ff 22%, #cdd4ff 62%, #c2c8ff 100%)",
            margin: "0 auto 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 40px var(--et-accent-glow), 0 0 80px var(--et-accent-glow)",
          }}
        >
        </div>
        <h1 style={{ fontSize: isMobile ? 30 : 40, fontWeight: "900", color: tokens.text, marginBottom: 10 }}>{t("邀请有礼", "Invite & Earn")}</h1>
        <p style={{ fontSize: 15, color: tokens.textAlpha(0.55) }}>{t("邀请好友，获得现金返佣与好友福利", "Invite friends and earn cash commission plus friend benefits")}</p>

        {/* Rules Banner */}
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 16, padding: "8px 16px", background: isLight ? "#ffffff" : tokens.textAlpha(0.05), borderRadius: 999, border: `1px solid ${isLight ? "rgba(20,21,26,0.14)" : tokens.borderAlpha(0.08)}`, boxShadow: isLight ? "0 1px 2px rgba(20,21,26,0.04)" : "none" }}>
          <button style={{ background: isLight ? "#f4f5f8" : tokens.card, border: `1px solid ${isLight ? "rgba(20,21,26,0.10)" : "transparent"}`, color: tokens.text, fontSize: 12, cursor: "pointer", padding: "2px 10px", borderRadius: 999 }}>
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
            background: "var(--et-surface-2)",
            border: "1px solid var(--et-border)",
            padding: "24px 28px",
          }}
        >
          <p style={{ fontSize: 12, color: "var(--et-text-muted)", marginBottom: 8 }}>{t("邀请的好友成为个人版会员", "When your invited friend becomes a personal member")}</p>
          <p style={{ fontSize: 22, fontWeight: "700", color: "var(--et-text)" }}>
            {t("可获其购买套餐", "Earn")} <span style={{ color: "var(--et-accent)" }}>20%</span> {t("现金返佣", "cash commission")}
          </p>
          <p style={{ fontSize: 12, color: "var(--et-text-subtle)", marginTop: 8 }}>
            {t("现金返佣将在 1-3 个工作日后进入可提现状态", "Cash becomes withdrawable after 1-3 business days")}
          </p>
        </div>
        <div
          style={{
            flex: 1,
            maxWidth: 580,
            borderRadius: 16,
            // Light: a soft brand-purple highlight card that stays in the light
            // system (tinted lavender fill + purple hairline), so it sits in
            // harmony with the left card instead of a jarring dark block.
            // Dark: original teal gradient, untouched.
            background: isLight
              ? "linear-gradient(135deg, rgba(107,78,255,0.10), rgba(107,78,255,0.04))"
              : "linear-gradient(135deg, #0a3a4a, #0a2a4a)",
            border: isLight ? "1px solid rgba(107,78,255,0.28)" : "1px solid rgba(95,223,223,0.15)",
            padding: "24px 28px",
          }}
        >
          <p style={{ fontSize: 12, color: "var(--et-text-muted)", marginBottom: 8 }}>{t("好友获得福利", "Your friend gets a benefit")}</p>
          <p style={{ fontSize: 22, fontWeight: "700", color: "var(--et-text)" }}>
            <span style={{ color: isLight ? "#6B4EFF" : "#5FDFDF" }}>10%</span> {t("额外算力", "extra credits")}
          </p>
          <p style={{ fontSize: 12, color: "var(--et-text-subtle)", marginTop: 8 }}>
            {t("好友购买个人版套餐后，额外获得套餐 10% 算力", "After buying a personal plan, your friend gets 10% extra credits")}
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
            border: `1px solid ${cardBorder}`,
            boxShadow: cardShadow,
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: "600", color: tokens.text, marginBottom: 16 }}>{t("我的邀请链接", "My Invite Link")}</h3>

          <div style={{ marginBottom: 12 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("邀请链接", "Invite link")}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className={isLight ? "et-input-light" : undefined}
                readOnly
                value={inviteUrl || (loaded ? "" : t("加载中…", "Loading…"))}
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
                onMouseEnter={(e) => { if (isLight && copied !== "link") e.currentTarget.style.filter = "brightness(0.96)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.filter = "none"; }}
                style={{
                  padding: "8px 18px",
                  minHeight: 44,
                  borderRadius: 999,
                  ...(copied === "link" ? copiedBtn : primaryBtn),
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "filter 0.16s ease, background 0.2s, box-shadow 0.16s",
                  outline: "none",
                }}
                onFocus={(e) => { if (isLight) e.currentTarget.style.boxShadow = "0 4px 14px rgba(107,78,255,0.28), 0 0 0 3px rgba(107,78,255,0.18)"; }}
                onBlur={(e) => { e.currentTarget.style.boxShadow = ""; }}
              >
                {copied === "link" ? t("已复制 ✓", "Copied ✓") : t("复制链接", "Copy link")}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("邀请码", "Invite code")}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className={isLight ? "et-input-light" : undefined}
                readOnly
                value={code || (loaded ? "" : t("加载中…", "Loading…"))}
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
                onMouseEnter={(e) => { if (isLight && copied !== "code") e.currentTarget.style.filter = "brightness(0.96)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.filter = "none"; }}
                style={{
                  padding: "8px 18px",
                  minHeight: 44,
                  borderRadius: 999,
                  ...(copied === "code" ? copiedBtn : primaryBtn),
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "filter 0.16s ease, background 0.2s, box-shadow 0.16s",
                  outline: "none",
                }}
                onFocus={(e) => { if (isLight) e.currentTarget.style.boxShadow = "0 4px 14px rgba(107,78,255,0.28), 0 0 0 3px rgba(107,78,255,0.18)"; }}
                onBlur={(e) => { e.currentTarget.style.boxShadow = ""; }}
              >
                {copied === "code" ? t("已复制 ✓", "Copied ✓") : t("复制邀请码", "Copy code")}
              </button>
            </div>
          </div>

          <p style={{ fontSize: 12, color: tokens.textAlpha(0.3), lineHeight: 1.6 }}>
            {t("分享链接给好友，好友注册并购买个人版会员后，你获得现金返佣，好友获得额外福利", "Share the link — after your friend signs up and buys a personal plan, you earn cash commission and they get an extra benefit")}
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
            border: `1px solid ${cardBorder}`,
            boxShadow: cardShadow,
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
            {qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrUrl}
                alt={t("邀请二维码", "Invite QR code")}
                width={138}
                height={138}
                style={{ display: "block", borderRadius: 2 }}
              />
            ) : (
              <span style={{ fontSize: 12, color: "#888" }}>
                {loaded ? t("暂不可用", "Unavailable") : t("加载中…", "Loading…")}
              </span>
            )}
          </div>
          <button
            onClick={handleDownloadQR}
            onMouseEnter={(e) => { if (isLight) { e.currentTarget.style.borderColor = "rgba(20,21,26,0.26)"; e.currentTarget.style.background = "#fafafd"; } }}
            onMouseLeave={(e) => { if (isLight) { e.currentTarget.style.borderColor = "rgba(20,21,26,0.16)"; e.currentTarget.style.background = "#ffffff"; } }}
            onFocus={(e) => { if (isLight) e.currentTarget.style.boxShadow = "0 1px 2px rgba(20,21,26,0.04), 0 0 0 3px rgba(107,78,255,0.16)"; }}
            onBlur={(e) => { if (isLight) e.currentTarget.style.boxShadow = "0 1px 2px rgba(20,21,26,0.04)"; }}
            style={{
              width: "100%",
              padding: "10px 0",
              minHeight: 44,
              borderRadius: 999,
              ...secondaryBtn,
              fontSize: 13,
              cursor: "pointer",
              fontWeight: 600,
              transition: "background 0.16s, border-color 0.16s, box-shadow 0.16s",
              outline: "none",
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
            border: `1px solid ${cardBorder}`,
            boxShadow: cardShadow,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
            <span>⏳</span>
            <span style={{ fontSize: 15, fontWeight: "600", color: tokens.text }}>{t("我的邀请进度", "My Invite Progress")}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: isMobile ? 48 : 80 }}>
            {[
              { num: formatCash(cashPendingFen), label: t("待结算现金", "Pending cash") },
              { num: formatCash(cashAvailableFen), label: t("可提现现金", "Withdrawable cash") },
              { num: invitedCount, label: t("邀请好友数量", "Friends invited") },
            ].map((stat) => (
              <div key={stat.label} style={{ textAlign: "center" }}>
                <p style={{ fontSize: isMobile ? 28 : 34, fontWeight: "900", color: tokens.text, lineHeight: 1, marginBottom: 6 }}>{stat.num}</p>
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
            { step: "Step.3", title: t("双方获得奖励", "Both get rewards"), icon: "🎁", desc: t("你获得20%现金返佣，好友获得10%额外算力", "You earn 20% cash commission; your friend gets 10% extra credits") },
          ].map((s, i) => (
            <div key={s.step} style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "center", width: isMobile ? "100%" : "auto" }}>
              <div
                style={{
                  width: isMobile ? "100%" : 220,
                  background: tokens.card,
                  borderRadius: 12,
                  padding: "20px 16px",
                  border: `1px solid ${cardBorder}`,
                  boxShadow: cardShadow,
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
                    background: "var(--et-accent-soft)",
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
