"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { LogoMark } from "@/components/Logo";
import WalletPanel from "@/components/Pay/WalletPanel";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { logout } from "@/lib/logout";
import ApiKeyModal from "@/components/ApiKeyModal";
import HamburgerMenu from "@/components/HamburgerMenu";
import AccountModal from "@/components/AccountModal";
import FeedbackModal from "@/components/FeedbackModal";
import MobileMoreSheet from "@/components/MobileMoreSheet";
import Toast from "@/components/Toast";
import { useTourActive } from "@/lib/tour-bus";

// data-tour 锚点:把侧栏导航项映射到全站导览(GlobalTour)的高亮 key。
const NAV_TOUR: Record<string, string> = {
  "/agent/aiTool": "nav-aitool",
  "/agent/spokesperson": "nav-avatar",
  "/agent/clip": "nav-clip",
  "/agent/asset": "nav-asset",
  "/agent/create": "nav-create",
};
import AbstractAvatar, { avatarSeed } from "@/components/Auth/AbstractAvatar";

const navItems = [
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
        <polyline points="9,22 9,12 15,12 15,22" />
      </svg>
    ),
    labelZh: "创意",
    labelEn: "Create",
    href: "/agent/create",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
      </svg>
    ),
    labelZh: "AI工具",
    labelEn: "AI Tools",
    href: "/agent/aiTool",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <circle cx="12" cy="8" r="4" />
        <path d="M5.5 21a6.5 6.5 0 0113 0" />
        <path d="M19 3l2 2-2 2M5 3L3 5l2 2" />
      </svg>
    ),
    labelZh: "数字人",
    labelEn: "Avatar",
    href: "/agent/spokesperson",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="2.5" y="6.5" width="19" height="14" rx="2" />
        <path d="M2.5 10.5h19" />
        <path d="M5 6.5l2.2-3 3 3M10 6.5l2.2-3 3 3M15 6.5l2.2-3 3 3" strokeLinejoin="round" />
      </svg>
    ),
    labelZh: "视频剪辑",
    labelEn: "Clips",
    href: "/agent/clip",
  },
  {
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
        <polygon points="9,17 9,11 15,14" fill="currentColor" stroke="none" />
      </svg>
    ),
    labelZh: "我的资产",
    labelEn: "My Assets",
    href: "/agent/asset",
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  // Light theme washes out the low-alpha gold on the near-white sidebar, so the
  // 算力余额 / 开会员 card is nearly invisible. In light mode swap to deeper,
  // more saturated amber (solid ink for the amount, darker gold text/border/bg)
  // for WCAG-readable contrast. Dark mode keeps its original soft-gold look.
  const isLight = mode === "light";
  const goldCard = {
    border: isLight ? "1px solid rgba(232,185,35,0.70)" : "1px solid rgba(255,215,0,0.4)",
    background: isLight
      ? "linear-gradient(160deg, rgba(255,207,51,0.34), rgba(232,185,35,0.18))"
      : "linear-gradient(160deg, rgba(255,215,0,0.13), rgba(255,215,0,0.04))",
    borderHover: isLight ? "rgba(240,194,43,1)" : "rgba(255,215,0,0.65)",
    borderRest: isLight ? "rgba(232,185,35,0.70)" : "rgba(255,215,0,0.4)",
    star: isLight ? "#F0C22B" : "#FFD700",
    label: isLight ? "#7A5B00" : "rgba(255,215,0,0.6)",
    divider: isLight ? "rgba(232,185,35,0.50)" : "rgba(255,215,0,0.18)",
    cta: isLight ? "#7A5B00" : "#FFD700",
  };
  const [showQR, setShowQR] = useState(true);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showApiModal, setShowApiModal] = useState(false);
  const [showHamburger, setShowHamburger] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showMobileSheet, setShowMobileSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showWallet, setShowWallet] = useState(false);
  const tourActive = useTourActive();

  // 公众号二维码弹窗:进入 20 秒后自动消失(× 仍可手动关);引导期间也不显示。
  useEffect(() => {
    const id = window.setTimeout(() => setShowQR(false), 20000);
    return () => window.clearTimeout(id);
  }, []);
  // 算力余额：/api/user/me 现在返回 credits（登录用户）。挂载时拉一次初始余额，
  // 充值成功 / 钱包面板回调再实时更新。
  const [balance, setBalance] = useState<number | null>(null);
  // 头像：自定义头像 avatarUrl（预设/上传，优先显示，与个人中心同步）；
  // avatarUser 是 phone+nickname 种子，未设自定义头像时用它画确定性抽象头像；
  // 两者都来自同一次 /api/user/me。未登录 → avatarUser=null → 占位人形图标。
  const [avatarUrl, setAvatarUrl] = useState<string>("");
  const [avatarUser, setAvatarUser] = useState<{ phone: string; nickname: string } | null>(null);

  const refreshProfile = useCallback(async () => {
    try {
      const r = await fetch("/api/user/me", { cache: "no-store" });
      const d = r.ok ? await r.json() : null;
      if (!d) {
        setBalance(null);
        setAvatarUrl("");
        setAvatarUser(null);
        return;
      }
      if (typeof d.credits === "number") setBalance(d.credits);
      if (typeof d.avatarUrl === "string") setAvatarUrl(d.avatarUrl);
      setAvatarUser({ phone: d.phone || "", nickname: d.nickname || "" });
    } catch {
      // 保持当前 UI，避免短暂网络抖动把侧栏清空。
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [pathname, refreshProfile]);

  useEffect(() => {
    const onFocus = () => { void refreshProfile(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshProfile();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refreshProfile]);

  // 个人中心保存头像后会 dispatch 此事件 → 无需整页刷新即时同步侧栏头像。
  useEffect(() => {
    function onAvatarChanged(e: Event) {
      const next = (e as CustomEvent<{ avatarUrl?: string }>).detail?.avatarUrl;
      if (typeof next === "string") setAvatarUrl(next);
    }
    window.addEventListener("engintel:avatar-changed", onAvatarChanged);
    return () => window.removeEventListener("engintel:avatar-changed", onAvatarChanged);
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  // 领100算力：调 /api/credits/claim 一次性发放,更新余额;已领过则置「已领取」。
  const [claimingWelcome, setClaimingWelcome] = useState(false);
  const [welcomeClaimed, setWelcomeClaimed] = useState(false);
  async function claimWelcomeCredit() {
    if (claimingWelcome || welcomeClaimed) return;
    setClaimingWelcome(true);
    try {
      const res = await fetch("/api/credits/claim", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        if (typeof d.balance === "number") setBalance(d.balance);
        setWelcomeClaimed(true);
        showToast(d.credited === false
          ? t("你已经领取过了", "Already claimed")
          : t(`已领取 ${d.amount ?? 100} 算力`, `Claimed ${d.amount ?? 100} credits`));
      } else if (res.status === 401) {
        showToast(t("请先登录再领取", "Log in to claim"));
      } else {
        showToast(t("领取失败，请稍后再试", "Claim failed — try again"));
      }
    } catch {
      showToast(t("领取失败，请稍后再试", "Claim failed — try again"));
    } finally {
      setClaimingWelcome(false);
    }
  }

  async function handleLogout() {
    await logout(router);
  }

  function handleClickOutside() {
    if (showUserMenu) setShowUserMenu(false);
  }

  // Shared overlays — rendered for BOTH the mobile and desktop chrome so that
  // every feature in this wave is reachable on a phone, not just on desktop.
  const sharedOverlays = (
    <>
      {showMobileSheet && (
        <MobileMoreSheet
          onClose={() => setShowMobileSheet(false)}
          onAccount={() => setShowAccountModal(true)}
          onFeedback={() => setShowFeedbackModal(true)}
        />
      )}
      {showAccountModal && (
        <AccountModal onClose={() => setShowAccountModal(false)} />
      )}
      {showFeedbackModal && (
        <FeedbackModal
          onClose={() => setShowFeedbackModal(false)}
          onToast={showToast}
          page={pathname}
        />
      )}
      {toast && <Toast message={toast} placement={isMobile ? "center" : "sidebar"} />}
    </>
  );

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
            background: "var(--et-sidebar)",
            borderTop: `1px solid ${tokens.borderAlpha(0.06)}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-around",
            zIndex: 50,
          }}
        >
          {/* Mobile bottom nav is intentionally lean — only 创意 + 我的资产
              (plus VIP + 我的 below). AI工具 is desktop-only. */}
          {navItems
            .filter((item) => item.href === "/agent/create" || item.href === "/agent/asset")
            .map((item) => {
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
                  color: isActive ? tokens.text : tokens.textAlpha(0.45),
                  textDecoration: "none",
                  flex: 1,
                  height: "100%",
                }}
              >
                <span style={{ fontWeight: isActive ? "bold" : "normal" }}>{item.icon}</span>
                <span style={{ fontSize: 10, fontWeight: isActive ? "700" : "400" }}>{t(item.labelZh, item.labelEn)}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setShowWallet(true)}
            aria-label={t("钱包", "Wallet")}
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
            <span style={{ fontSize: 16, color: "var(--et-accent)" }}>✦</span>
            <span style={{ fontSize: 10, fontWeight: "700", color: "var(--et-accent)" }}>{t("钱包", "Wallet")}</span>
          </button>
          <button
            onClick={() => setShowWallet(true)}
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
            <span style={{ fontSize: 16, color: "#FFD700" }}>✦</span>
            <span style={{ fontSize: 10, fontWeight: "700", color: "#FFD700" }}>VIP</span>
          </button>
          {/* 我的 / More — the only door to account, notifications, feedback,
              support, theme and language on mobile */}
          <button
            onClick={() => setShowMobileSheet(true)}
            aria-label={t("我的", "More")}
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
              color: showMobileSheet ? tokens.text : tokens.textAlpha(0.45),
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >
            <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
              <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
              <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
              <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
            </svg>
            <span style={{ fontSize: 10, fontWeight: showMobileSheet ? "700" : "400" }}>{t("我的", "More")}</span>
          </button>
        </nav>

        <WalletPanel
          open={showWallet}
          onClose={() => setShowWallet(false)}
          balance={balance}
          onPaid={(b) => setBalance(b)}
        />
        {sharedOverlays}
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
    {/* 用户菜单 — 根层渲染，z-index 高于关闭遮罩，确保可点击 */}
    {showUserMenu && (
      <div
        style={{
          position: "fixed",
          bottom: 80,
          left: 95,
          background: tokens.card,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          borderRadius: 10,
          padding: "4px 0",
          zIndex: 200,
          minWidth: 148,
          boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
        }}
      >
        <button
          onClick={() => {
            setShowUserMenu(false);
            router.push("/agent/userCenter");
          }}
          style={{
            width: "100%",
            padding: "9px 16px",
            background: "none",
            border: "none",
            color: tokens.textAlpha(0.75),
            fontSize: 13,
            textAlign: "left",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v1h20v-1c0-3.3-6.7-5-10-5z" />
          </svg>
          {t("个人中心", "Profile")}
        </button>
        <button
          onClick={handleLogout}
          style={{
            width: "100%",
            padding: "9px 16px",
            background: "none",
            border: "none",
            color: tokens.danger,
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
          {t("退出登录", "Log Out")}
        </button>
      </div>
    )}
    <aside
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        height: "100dvh",
        width: "85px",
        background: "var(--et-sidebar)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        zIndex: 50,
        overflow: "hidden",
        borderRight: `1px solid ${tokens.borderAlpha(0.06)}`,
      }}
    >
      {/* Logo */}
      <div style={{ padding: "20px 0 12px", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div
          className="engintel-sidebar-mark"
          style={{
            position: "relative",
            padding: 2,
            filter: "drop-shadow(0 0 12px rgba(var(--et-accent-rgb),0.35))",
          }}
        >
          <LogoMark size={44} />
          <span
            style={{
              position: "absolute",
              top: -4,
              right: -4,
              fontSize: 8,
              color: tokens.textAlpha(0.8),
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
              data-tour={NAV_TOUR[item.href]}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: 56,
                gap: 4,
                color: isActive ? tokens.text : tokens.textAlpha(0.45),
                textDecoration: "none",
                transition: "color 0.2s",
              }}
            >
              <span style={{ fontWeight: isActive ? "bold" : "normal" }}>{item.icon}</span>
              <span style={{ fontSize: 11, fontWeight: isActive ? "700" : "400" }}>{t(item.labelZh, item.labelEn)}</span>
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
          gap: 8,
          paddingBottom: 16,
          width: "100%",
          overflowY: "auto",
          scrollbarWidth: "none",
        } as React.CSSProperties}
      >
        {/* 算力余额 + 开会员 合并入口 */}
        <button
          onClick={() => setShowWallet(true)}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: "calc(100% - 20px)",
            padding: "9px 10px",
            borderRadius: 14,
            cursor: "pointer",
            border: goldCard.border,
            background: goldCard.background,
            gap: 0,
            transition: "border-color 0.2s",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = goldCard.borderHover; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = goldCard.borderRest; }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 3, marginBottom: 1 }}>
            <span style={{ fontSize: 10, color: goldCard.star }}>✦</span>
            <span style={{ fontSize: 15, fontWeight: 800, color: "var(--et-text)", lineHeight: 1 }}>
              {balance === null ? "—" : balance.toLocaleString()}
            </span>
          </div>
          <span style={{ fontSize: 9, fontWeight: isLight ? 700 : 400, color: goldCard.label, marginBottom: 5 }}>
            {t("算力余额", "Credits")}
          </span>
          <div style={{ width: "70%", height: 1, background: goldCard.divider, marginBottom: 5 }} />
          <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <span style={{ fontSize: 10, color: goldCard.star }}>✦</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: goldCard.cta }}>{t("开会员", "Join VIP")}</span>
          </div>
        </button>

        {/* User Avatar + Logout —— 有头像渲染图片（圆形 cover），否则通用人形图标 */}
        <div style={{ position: "relative" }}>
          <div
            onClick={() => {
              setShowHamburger(false);
              setShowUserMenu(v => !v);
            }}
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: avatarUrl || avatarUser ? "var(--et-surface-3)" : tokens.border,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              overflow: "hidden",
              border: `1px solid ${tokens.borderAlpha(0.1)}`,
            }}
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={t("用户头像", "User avatar")}
                width={36}
                height={36}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : avatarUser ? (
              <AbstractAvatar seed={avatarSeed(avatarUser.phone, avatarUser.nickname)} />
            ) : (
              <svg width="18" height="18" fill={tokens.textAlpha(0.5)} viewBox="0 0 24 24">
                <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v1h20v-1c0-3.3-6.7-5-10-5z" />
              </svg>
            )}
          </div>
          {/* 用户菜单渲染在根层（见 return 顶部），避免被 aside 的 z-index 堆叠上下文困住 */}
        </div>

        {/* Compute Claim Badge — 一次性领取 100 算力 */}
        <div
          onClick={claimWelcomeCredit}
          style={{
            padding: "4px 8px",
            borderRadius: 999,
            background: welcomeClaimed ? "var(--et-surface-2)" : "var(--et-accent)",
            fontSize: 10,
            fontWeight: "700",
            color: welcomeClaimed ? "var(--et-text-subtle)" : "var(--et-text)",
            cursor: welcomeClaimed ? "default" : "pointer",
            whiteSpace: "nowrap",
            opacity: claimingWelcome ? 0.6 : 1,
          }}
        >
          {welcomeClaimed ? t("已领取", "Claimed") : claimingWelcome ? t("领取中…", "Claiming…") : t("领100算力", "Claim 100 Credits")}
        </div>

        {/* 新手教程 — 重开引导式聚光灯教程。不在生成页时先跳转,再 dispatch 事件
            让 inspiration 页的 GuidedTour 接住并重开(挂载后稍延迟确保监听就绪)。 */}
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("engintel:open-tour"))}
          aria-label={t("新手教程", "Tour")}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 3,
            background: "none",
            border: "none",
            padding: 0,
            color: tokens.textAlpha(0.5),
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
          }}
        >
          <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9a2.5 2.5 0 015 0c0 1.7-2.5 2-2.5 3.5" strokeLinecap="round" />
            <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
          </svg>
          <span style={{ fontSize: 10, fontWeight: 500 }}>{t("新手教程", "Tour")}</span>
        </button>

        {/* Feedback */}
        <button
          onClick={() => setShowFeedbackModal(true)}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            fontSize: 11,
            color: tokens.textAlpha(0.4),
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
          }}
        >
          {t("反馈", "Feedback")}
        </button>

        {/* Bell */}
        <svg
          onClick={() => router.push("/agent/notifications")}
          width="22" height="22" fill="none" stroke={tokens.textAlpha(0.5)} strokeWidth="1.8" viewBox="0 0 24 24" style={{ cursor: "pointer" }}
        >
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>

        {/* API */}
        <span
          onClick={() => setShowApiModal(true)}
          style={{ fontSize: 12, color: tokens.textAlpha(0.6), fontWeight: "500", cursor: "pointer" }}
        >
          API
        </span>

        {/* Hamburger */}
        <svg
          onClick={() => {
            setShowUserMenu(false);
            setShowHamburger(v => !v);
          }}
          width="20" height="20" fill="none" stroke={tokens.textAlpha(0.5)} strokeWidth="2" viewBox="0 0 24 24" style={{ cursor: "pointer" }}
        >
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </div>

      {/* Customer Service QR Popup */}
      {showQR && !tourActive && (
        <div
          style={{
            position: "fixed",
            bottom: 80,
            left: 95,
            background: tokens.card,
            borderRadius: 12,
            padding: 12,
            width: 160,
            border: `1px solid ${tokens.borderAlpha(0.1)}`,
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
              color: tokens.textAlpha(0.5),
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            ×
          </button>
          <p style={{ fontSize: 11, color: tokens.text, marginBottom: 8, lineHeight: 1.4 }}>
            {t("关注公众号 · 领算力", "Follow our WeChat Official Account · claim credits")}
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
            <img
              src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/wechat-qr.png"
              alt={t("引擎数智公众号二维码", "Engintel WeChat Official Account QR")}
              width={110}
              height={110}
              style={{ width: 110, height: 110, borderRadius: 4, display: "block" }}
            />
          </div>
        </div>
      )}

      {/* Hamburger Menu Popover */}
      {showHamburger && (
        <HamburgerMenu onClose={() => setShowHamburger(false)} />
      )}

      {/* API Key Modal */}
      {showApiModal && (
        <ApiKeyModal onClose={() => setShowApiModal(false)} onToast={showToast} />
      )}
    </aside>
    <WalletPanel
      open={showWallet}
      onClose={() => setShowWallet(false)}
      balance={balance}
      onPaid={(b) => setBalance(b)}
    />

    {sharedOverlays}
    </>
  );
}
