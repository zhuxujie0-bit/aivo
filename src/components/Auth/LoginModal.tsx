"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// ── Types ─────────────────────────────────────────────────────────────────────

interface LoginUser {
  id: string;
  phone: string;
  nickname: string;
  avatarUrl: string;
  bio: string;
  isNewUser: boolean;
}

interface LoginModalProps {
  /** Modal mode: parent toggles visibility. Defaults to true. Ignored when `asPage`. */
  open?: boolean;
  /** Modal mode: close handler. Not used in `asPage` mode. */
  onClose?: () => void;
  /** Modal mode: called with the logged-in user. In `asPage` mode the component redirects instead. */
  onLogin?: (user: LoginUser) => void;
  /**
   * Full-page variant: drops the dismiss overlay + close button, fills the
   * viewport, and on successful login ALWAYS redirects to `/agent/inspiration`
   * (the main generation page). Used by `src/app/login/page.tsx`.
   * NOTE: when `asPage` is true the component reads `useSearchParams()`, so the
   * consumer must wrap it in a <Suspense> boundary.
   */
  asPage?: boolean;
}

// ── Brand lock ────────────────────────────────────────────────────────────────
// Vectr-neutral: structural surfaces point at the global --et-* token layer
// (graphite-neutral); purple is retained only for CTAs / active states / accents.
const BG = "var(--et-surface-3)";
const CARD = "var(--et-surface)";
const PURPLE = "var(--et-accent)";
const PURPLE_LITE = "var(--et-accent-soft)";
const FONT = "'Noto Sans SC', 'PingFang SC', sans-serif";

// ── Carousel images ───────────────────────────────────────────────────────────
// 使用本站 public/gallery 占位素材；graphic-designer 后续提供 v2-login-hero-* 时替换。
const CAROUSEL_IMAGES = [
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/serum-1.jpg",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/serum-2.jpg",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/ginseng.jpg",
];

// ── Styles ────────────────────────────────────────────────────────────────────

const inputBase: React.CSSProperties = {
  width: "100%",
  padding: "15px 16px",
  borderRadius: 12,
  // Longhand (not the `border` shorthand) so the focus state can override just
  // borderColor without React's shorthand/longhand-conflict warning on blur.
  borderWidth: 1,
  borderStyle: "solid",
  borderColor: "rgba(var(--et-ink-rgb),0.1)",
  background: BG,
  color: "var(--et-text)",
  fontSize: 15,
  outline: "none",
  boxSizing: "border-box",
  fontFamily: FONT,
  transition: "border-color 0.2s, box-shadow 0.2s",
};

const FOCUS_STYLE: React.CSSProperties = {
  borderColor: PURPLE,
  boxShadow: "0 0 0 3px rgba(var(--et-accent-rgb),0.15)",
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function LoginModal({ open = true, onClose, onLogin, asPage = false }: LoginModalProps) {
  // In page mode the surface is always visible regardless of `open`.
  const isOpen = asPage ? true : open;

  // Router + redirect (page mode only). Hooks are always called; only used when asPage.
  const router = useRouter();
  const searchParams = useSearchParams();

  // Tab — page mode exposes an extra admin 密码登录 tab
  const [activeTab, setActiveTab] = useState<"wechat" | "phone" | "password">("phone");
  // Admin password login (page mode)
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  // Carousel
  const [carouselIdx, setCarouselIdx] = useState(0);
  const carouselTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Phone form
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // 焦点态 / 悬停态（内联样式无 :focus/:hover，靠 state 驱动）
  const [focused, setFocused] = useState<string | null>(null);
  const [ctaHover, setCtaHover] = useState(false);
  // 响应式：< 720px 收起左侧轮播，表单全宽
  const [narrow, setNarrow] = useState(false);

  // ── 微信扫码关注登录 ────────────────────────────────────────────────────────
  const [qrUrl, setQrUrl] = useState("");
  const [qrStatus, setQrStatus] = useState<"loading" | "ready" | "expired" | "error">("loading");
  const [qrError, setQrError] = useState("");
  const [bindStep, setBindStep] = useState(false);
  const [bindLoading, setBindLoading] = useState(false);
  const [bindError, setBindError] = useState("");
  // 轮询/过期定时器 + 在途守卫（避免泄漏与重复轮询）
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrExpiryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollInFlightRef = useRef(false);
  // 手动刷新触发器：bump 后重跑二维码 effect
  const [qrRefreshNonce, setQrRefreshNonce] = useState(0);

  // ── Narrow-viewport detection ──────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    const check = () => setNarrow(window.innerWidth < 720);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [isOpen]);

  // ── 从 URL 预填邀请码 ───────────────────────────────────────────────────────
  // 好友点开邀请链接 `…/login?inviteCode=XXXX` → 自动填入邀请码输入框（仍可手动改）。
  useEffect(() => {
    const fromUrl = searchParams.get("inviteCode");
    if (fromUrl && fromUrl.trim()) setInviteCode(fromUrl.trim());
  }, [searchParams]);

  // ── Carousel auto-play ────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    carouselTimer.current = setInterval(() => {
      setCarouselIdx((prev) => (prev + 1) % CAROUSEL_IMAGES.length);
    }, 5000);
    return () => { if (carouselTimer.current) clearInterval(carouselTimer.current); };
  }, [isOpen]);

  // ── Countdown ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (countdown <= 0) {
      if (countdownRef.current) clearInterval(countdownRef.current);
      return;
    }
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) { if (countdownRef.current) clearInterval(countdownRef.current); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => { if (countdownRef.current) clearInterval(countdownRef.current); };
  }, [countdown]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const resetForm = useCallback(() => {
    setPhone("");
    setCode("");
    setInviteCode("");
    setAgreed(false);
    setCountdown(0);
    setLoading(false);
    setError("");
    setSuccessMsg("");
    setActiveTab("phone");
    setFocused(null);
    setUsername("");
    setPassword("");
  }, []);

  const handleClose = useCallback(() => {
    if (asPage) return; // page mode has no dismiss affordance
    resetForm();
    onClose?.();
  }, [asPage, resetForm, onClose]);

  // Post-login destination is ALWAYS the 创意 landing hub (/agent/create — the
  // hero + composer + AI-tool gallery). Every login method (验证码 / 密码 / 微信扫码)
  // converges here via finishLogin/redirectAfterLogin. The `redirect` search param
  // is intentionally NOT honored — product requirement: "after login by ANY method,
  // always land on /agent/create". Deliberate tradeoff that drops deep-link redirect-back.
  const redirectAfterLogin = useCallback(() => {
    router.push("/agent/create");
  }, [router]);

  // Shared post-login path — page mode redirects, modal mode hands the user up and closes.
  // Reused by phone-OTP, password (page mode), and 微信扫码 success branches.
  const finishLogin = useCallback((user?: LoginUser) => {
    if (asPage) {
      redirectAfterLogin();
    } else {
      if (user) onLogin?.(user);
      handleClose();
    }
  }, [asPage, redirectAfterLogin, onLogin, handleClose]);

  const handleSendCode = async () => {
    // Guard: never fire while a request is in flight or the cooldown is active.
    // (The button is also disabled via `canSend`, but this blocks Enter-key /
    // double-fire races that the disabled attribute alone can miss.)
    if (loading || countdown > 0) return;
    setError("");
    setSuccessMsg("");
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setError("请输入有效的手机号");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // Start the countdown from the server's authoritative window so the
        // user can't spam-click back into the rate limit. Fallback 60s.
        const cooldown = Number(data.cooldown);
        setCountdown(Number.isFinite(cooldown) && cooldown > 0 ? Math.ceil(cooldown) : 60);
        setSuccessMsg(data.message || "验证码已发送");
      } else if (res.status === 429) {
        // Rate-limited — NOT a real failure. Honor `retryAfter` so the button
        // locks for exactly the remaining window and the user stops clicking.
        const retryAfter = Number(data.retryAfter);
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : 60;
        // Long hourly-cap waits aren't useful as a live countdown — show the
        // message but don't lock the button for an hour.
        if (wait <= 120) setCountdown(wait);
        setError(data.error || `请 ${wait} 秒后再试`);
      } else {
        // Genuine 5xx / unexpected — surface a retryable failure.
        setError(data.error || "发送失败，请重试");
      }
    } catch {
      setError("网络异常，请稍后重试");
    }
    setLoading(false);
  };

  const handleLogin = async () => {
    setError("");
    if (!phone.trim() || !code.trim()) {
      setError("请填写手机号和验证码");
      return;
    }
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/sms/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          code: code.trim(),
          // 邀请码选填：带上去，后端仅在「真正新注册」时据此发放双方各 100 算力。
          ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        finishLogin(data.user);
      } else {
        setError(data.error || "登录失败");
      }
    } catch {
      setError("网络异常，请稍后重试");
    }
    setLoading(false);
  };

  // ── Admin password login (page mode, legacy /api/auth) ────────────────────
  const handlePasswordLogin = async () => {
    setError("");
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (res.ok) {
        redirectAfterLogin();
      } else {
        setError(data.error || "用户名或密码错误");
      }
    } catch {
      setError("网络异常，请稍后重试");
    }
    setLoading(false);
  };

  // ── 微信扫码：绑定手机号（仅新用户/未绑定时出现）──────────────────────────
  const handleBindPhone = async () => {
    setBindError("");
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setBindError("请输入有效的手机号");
      return;
    }
    if (code.trim().length !== 6) {
      setBindError("请输入 6 位验证码");
      return;
    }
    setBindLoading(true);
    try {
      const res = await fetch("/api/auth/wechat/bind-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), code: code.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        finishLogin(data.user);
      } else {
        setBindError(data.error || "绑定失败，请重试");
      }
    } catch {
      setBindError("网络异常，请稍后重试");
    }
    setBindLoading(false);
  };

  const handlePhoneInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/\D/g, "").slice(0, 11);
    setPhone(v);
    setError("");
  };

  const handleCodeInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
    setCode(v);
    setError("");
  };

  const canSend = phone.trim().length === 11 && countdown === 0 && !loading;
  const canLogin = phone.trim().length === 11 && code.trim().length === 6 && agreed && !loading;

  // finishLogin via ref so the 微信 QR effect doesn't re-create the QR when
  // finishLogin's identity changes on unrelated re-renders.
  const finishLoginRef = useRef(finishLogin);
  useEffect(() => { finishLoginRef.current = finishLogin; }, [finishLogin]);

  // ── 微信扫码：进入 wechat tab → 建二维码 + 轮询登录态（含手动刷新 nonce）──────
  useEffect(() => {
    if (!isOpen || activeTab !== "wechat" || bindStep) return;
    let cancelled = false;

    const stop = () => {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      if (qrExpiryRef.current) { clearTimeout(qrExpiryRef.current); qrExpiryRef.current = null; }
    };

    const poll = async (scene: string) => {
      if (pollInFlightRef.current) return;       // 在途守卫，避免重叠请求
      pollInFlightRef.current = true;
      try {
        const res = await fetch(`/api/auth/wechat/status?scene=${encodeURIComponent(scene)}`);
        const data = await res.json();
        if (cancelled) return;
        if (data.status === "authorized") {
          stop();
          if (data.needBindPhone) {
            setBindStep(true);                   // 切到绑定步骤（effect 因 bindStep 守卫自停）
          } else {
            finishLoginRef.current();
          }
        } else if (data.status === "expired") {
          stop();
          setQrStatus("expired");
        }
        // pending → 继续轮询
      } catch {
        /* 网络抖动：下个 interval 再试 */
      } finally {
        pollInFlightRef.current = false;
      }
    };

    const create = async () => {
      setQrStatus("loading");
      setQrError("");
      setQrUrl("");
      try {
        const res = await fetch("/api/auth/wechat/qrcode", { method: "POST" });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.qrUrl || !data.scene) {
          setQrStatus("error");
          setQrError(data.error || "二维码生成失败");
          return;
        }
        setQrUrl(data.qrUrl);
        setQrStatus("ready");
        pollRef.current = setInterval(() => poll(data.scene), 1500);
        const ms = (typeof data.expiresIn === "number" ? data.expiresIn : 600) * 1000;
        qrExpiryRef.current = setTimeout(() => {
          if (cancelled) return;
          stop();
          setQrStatus("expired");
        }, ms);
      } catch {
        if (!cancelled) { setQrStatus("error"); setQrError("网络异常，请重试"); }
      }
    };

    create();
    return () => { cancelled = true; stop(); };
  }, [isOpen, activeTab, bindStep, qrRefreshNonce]);

  // ── Keyboard submit ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
      if (e.key === "Enter" && canLogin) handleLogin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, canLogin, handleClose]);

  if (!isOpen) return null;

  const showCarousel = !narrow;

  // 焦点态合成样式
  const fieldStyle = (key: string, extra?: React.CSSProperties): React.CSSProperties => ({
    ...inputBase,
    ...(focused === key ? FOCUS_STYLE : null),
    ...extra,
  });

  return (
    <div
      style={{
        position: asPage ? "relative" : "fixed",
        inset: asPage ? undefined : 0,
        minHeight: asPage ? "100dvh" : undefined,
        zIndex: asPage ? undefined : 999,
        background: asPage ? "var(--et-bg)" : "rgba(0,0,0,0.65)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: FONT,
        padding: 16,
      }}
      onClick={asPage ? undefined : handleClose}
    >
      {/* Motion background v2 — liquid glass + abstract flowing lines behind the card.
          Back→front paint order: ambient glows → frosted glass (blurs only the
          glows) → crisp flowing lines → specular sheen sweep. EVERY layer is
          pointerEvents:none so the wrapper's click-outside-to-dismiss still fires.
          data-login-bg drives the prefers-reduced-motion static fallback in globals.css. */}
      <div
        aria-hidden
        data-login-bg
        style={{ position: "absolute", inset: 0, zIndex: 0, overflow: "hidden", pointerEvents: "none" }}
      >
        {/* Layer 0 — ambient purple/violet glows */}
        <div className="login-glow login-glow-a" />
        <div className="login-glow login-glow-b" />
        {/* Layer 1 — frosted glass sheet (refracts the diffuse glows beneath only) */}
        <div className="login-glass" />
        {/* Layer 2 — abstract flowing contour lines (crisp, above the glass) */}
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 800 600"
          preserveAspectRatio="xMidYMid slice"
          style={{ position: "absolute", inset: 0, display: "block", pointerEvents: "none" }}
        >
          <g className="login-lines-a">
            <path d="M -40 180 C 160 80, 360 280, 560 170 S 900 120, 880 200" stroke={PURPLE} strokeOpacity="0.16" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <path d="M -40 320 C 200 240, 380 420, 600 320 S 880 280, 880 350" stroke={PURPLE} strokeOpacity="0.16" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <path d="M -40 460 C 180 400, 420 540, 620 460 S 880 430, 880 500" stroke={PURPLE} strokeOpacity="0.16" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </g>
          <g className="login-lines-b">
            <path d="M -40 120 C 240 60, 520 200, 880 90" stroke={PURPLE_LITE} strokeOpacity="0.12" strokeWidth="1" fill="none" strokeLinecap="round" />
            <path d="M -40 540 C 260 600, 560 460, 880 560" stroke={PURPLE_LITE} strokeOpacity="0.12" strokeWidth="1" fill="none" strokeLinecap="round" />
          </g>
        </svg>
        {/* Layer 3 — specular sheen sweep (the liquid-glass gloss) */}
        <div className="login-sheen" />
      </div>

      {/* Split card */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          width: showCarousel ? "min(790px, 94vw)" : "min(440px, 94vw)",
          maxHeight: "92dvh",
          background: CARD,
          border: "1px solid var(--et-border)",
          borderRadius: showCarousel ? 30 : 24,
          boxShadow: "0 30px 80px rgba(20,21,26,0.16), inset 0 1px 0 rgba(var(--et-ink-rgb),0.06)",
          overflow: "hidden",
          display: "flex",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── LEFT: promo carousel ── */}
        {showCarousel && (
          <div style={{ flex: "0 0 340px", position: "relative", overflow: "hidden" }}>
            {CAROUSEL_IMAGES.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={url}
                alt=""
                style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", opacity: i === carouselIdx ? 1 : 0,
                  transition: "opacity 0.5s ease",
                }}
              />
            ))}
            {/* Scrim */}
            <div style={{
              position: "absolute", inset: 0,
              background: "linear-gradient(160deg, rgba(13,13,26,0.15) 0%, rgba(13,13,26,0.78) 100%)",
            }} />
            {/* Tagline */}
            <div style={{ position: "absolute", left: 32, bottom: 56, right: 32 }}>
              <div style={{ fontSize: 26, fontWeight: 800, color: "#fff", lineHeight: 1.25, letterSpacing: "0.5px" }}>
                AI 电商视觉 一键生成
              </div>
              <div style={{ fontSize: 14, color: "rgba(var(--et-ink-rgb),0.7)", marginTop: 10 }}>
                商品图 · 详情页 · 营销视频，分钟级交付
              </div>
            </div>
            {/* Dots */}
            <div style={{ position: "absolute", bottom: 24, left: 32, display: "flex", gap: 6 }}>
              {CAROUSEL_IMAGES.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCarouselIdx(i)}
                  aria-label={`第 ${i + 1} 张`}
                  style={{
                    width: i === carouselIdx ? 22 : 6, height: 6,
                    borderRadius: 3, border: "none", padding: 0,
                    background: i === carouselIdx ? PURPLE : "rgba(var(--et-ink-rgb),0.35)",
                    cursor: "pointer", transition: "all 0.3s",
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── RIGHT: form ── */}
        <div style={{
          flex: 1, position: "relative",
          padding: "40px 44px 44px",
          maxHeight: "92dvh", overflowY: "auto",
          display: "flex", flexDirection: "column",
        }}>
          {/* Close (modal mode only — page mode has no dismiss) */}
          {!asPage && (
            <button
              onClick={handleClose}
              aria-label="关闭"
              style={{
                position: "absolute", top: 18, right: 18,
                width: 30, height: 30, borderRadius: "50%",
                background: BG, border: "1px solid rgba(var(--et-ink-rgb),0.1)",
                color: "rgba(var(--et-ink-rgb),0.6)", fontSize: 16, lineHeight: 1,
                cursor: "pointer", padding: 0,
              }}
            >
              ×
            </button>
          )}

          {/* Incentive pill */}
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 8, alignSelf: "flex-start",
            padding: "7px 14px", borderRadius: 999,
            background: "rgba(var(--et-accent-rgb),0.12)", border: "1px solid rgba(var(--et-accent-rgb),0.28)",
            marginBottom: 22,
          }}>
            <span style={{ color: PURPLE, fontSize: 13 }}>✦</span>
            <span style={{ fontSize: 12.5, color: "rgba(var(--et-ink-rgb),0.82)" }}>
              新用户登录即领 <span style={{ color: PURPLE, fontWeight: 700 }}>100 算力</span>
            </span>
          </div>

          {/* Welcome title */}
          <div style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: "var(--et-text)", margin: 0, letterSpacing: "0.5px" }}>
              欢迎登录
            </h2>
            <p style={{ fontSize: 14, color: "rgba(var(--et-ink-rgb),0.55)", margin: "8px 0 0" }}>
              开启您的 AI 创作之旅
            </p>
          </div>

          {/* Segmented tabs — equal-size method cards (grid 1fr columns so every
              option is byte-identical in width/height regardless of label length;
              metallic/Apple-light: --et-surface resting, --et-accent active). */}
          {(() => {
            const tabs = [
              ["wechat", "微信扫码"],
              ["phone", "验证码登录"],
              // Admin password entry — only exposed on the full-page /login surface.
              ...(asPage ? ([["password", "密码登录"]] as const) : []),
            ] as const;
            return (
          <div style={{
            display: "grid",
            gridTemplateColumns: `repeat(${tabs.length}, 1fr)`,
            gap: 6, padding: 5, borderRadius: 14,
            background: BG, border: "1px solid var(--et-border)", marginBottom: 24,
          }}>
            {tabs.map(([key, label]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  style={{
                    // Identical box for every option: full cell + fixed height,
                    // minWidth:0 so a longer label can never force unequal widths.
                    width: "100%", minWidth: 0, height: 40,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    borderRadius: 10, padding: 0,
                    fontSize: 14, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
                    transition: "all 0.2s", fontFamily: FONT,
                    background: active ? "var(--et-surface)" : "transparent",
                    color: active ? "var(--et-text)" : "var(--et-text-muted)",
                    border: active
                      ? "1px solid var(--et-accent)"
                      : "1px solid transparent",
                    boxShadow: active
                      ? "0 1px 4px rgba(var(--et-ink-rgb),0.10), inset 0 0 0 2px rgba(var(--et-accent-rgb),0.10)"
                      : "none",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
            );
          })()}

          {/* Tab content */}
          {activeTab === "wechat" ? (
            bindStep ? (
              /* 首次微信登录 → 绑定手机号 */
              <div style={{ display: "flex", flexDirection: "column" }}>
                <p style={{ fontSize: 13, color: "rgba(var(--et-ink-rgb),0.6)", margin: "0 0 16px", textAlign: "center" }}>
                  首次登录，请绑定手机号
                </p>
                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{
                    ...inputBase, width: 62, flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 14, color: "rgba(var(--et-ink-rgb),0.65)",
                  }}>
                    +86
                  </div>
                  <input
                    type="tel"
                    value={phone}
                    onChange={handlePhoneInput}
                    onFocus={() => setFocused("bindphone")}
                    onBlur={() => setFocused(null)}
                    placeholder="请输入手机号"
                    maxLength={11}
                    autoFocus
                    style={fieldStyle("bindphone", { flex: 1 })}
                  />
                </div>
                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <input
                    type="text"
                    value={code}
                    onChange={handleCodeInput}
                    onFocus={() => setFocused("bindcode")}
                    onBlur={() => setFocused(null)}
                    placeholder="请输入验证码"
                    maxLength={6}
                    style={fieldStyle("bindcode", { flex: 1 })}
                  />
                  <button
                    onClick={handleSendCode}
                    disabled={!canSend}
                    style={{
                      width: 128, flexShrink: 0, padding: "15px 0",
                      borderRadius: 12, fontSize: 14, fontWeight: 600,
                      fontFamily: FONT, transition: "all 0.2s",
                      cursor: canSend ? "pointer" : "default",
                      background: canSend ? "rgba(var(--et-accent-rgb),0.14)" : BG,
                      border: canSend ? "1px solid rgba(var(--et-accent-rgb),0.32)" : "1px solid rgba(var(--et-ink-rgb),0.08)",
                      color: canSend ? PURPLE_LITE : "rgba(var(--et-ink-rgb),0.3)",
                    }}
                  >
                    {loading && countdown === 0 ? "发送中…" : countdown > 0 ? `重新获取(${countdown}s)` : "获取验证码"}
                  </button>
                </div>
                <div style={{ minHeight: 18, marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {(bindError || error) && (
                    <p style={{ fontSize: 12, color: "#ff6b6b", textAlign: "center", margin: 0 }}>{bindError || error}</p>
                  )}
                  {!(bindError || error) && successMsg && (
                    <p style={{ fontSize: 12, color: "#4ade80", textAlign: "center", margin: 0 }}>{successMsg}</p>
                  )}
                </div>
                <button
                  onClick={handleBindPhone}
                  disabled={bindLoading || phone.trim().length !== 11 || code.trim().length !== 6}
                  style={{
                    width: "100%", padding: 16, borderRadius: 12, border: "none",
                    marginTop: 14, fontSize: 16, fontWeight: 700, letterSpacing: 4,
                    color: "#fff", fontFamily: FONT,
                    transition: "opacity 0.2s, box-shadow 0.2s",
                    cursor: (bindLoading || phone.trim().length !== 11 || code.trim().length !== 6) ? "default" : "pointer",
                    background: (bindLoading || phone.trim().length !== 11 || code.trim().length !== 6)
                      ? "rgba(var(--et-accent-rgb),0.25)"
                      : "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))",
                  }}
                >
                  {bindLoading ? "绑定中..." : "完成绑定"}
                </button>
              </div>
            ) : (
              /* 扫码二维码 + 轮询态 */
              <div style={{
                padding: "20px 0", display: "flex", flexDirection: "column",
                alignItems: "center", gap: 16,
              }}>
                <div style={{
                  width: 200, height: 200, borderRadius: 16, background: "#fff",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  overflow: "hidden", position: "relative",
                }}>
                  {qrStatus === "ready" && qrUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={qrUrl} alt="微信登录二维码" width={184} height={184} style={{ display: "block" }} />
                  ) : qrStatus === "loading" ? (
                    <span style={{ fontSize: 13, color: "#888" }}>二维码生成中…</span>
                  ) : (
                    <div style={{
                      position: "absolute", inset: 0, display: "flex", flexDirection: "column",
                      alignItems: "center", justifyContent: "center", gap: 10,
                      background: "var(--et-surface)",
                    }}>
                      <p style={{ fontSize: 13, color: "rgba(var(--et-ink-rgb),0.7)", margin: 0 }}>
                        {qrStatus === "expired" ? "二维码已过期" : (qrError || "二维码生成失败")}
                      </p>
                      <button
                        onClick={() => setQrRefreshNonce((n) => n + 1)}
                        style={{
                          padding: "8px 18px", borderRadius: 10, fontSize: 13, fontWeight: 600,
                          fontFamily: FONT, cursor: "pointer", color: "#fff", border: "none",
                          background: "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))",
                        }}
                      >
                        点击刷新
                      </button>
                    </div>
                  )}
                </div>
                <p style={{ fontSize: 14, color: "var(--et-text)", fontWeight: 600, margin: 0 }}>请使用微信扫码关注公众号</p>
                <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.4)", margin: 0 }}>扫码关注后自动登录，首次需绑定手机号</p>
              </div>
            )
          ) : activeTab === "password" ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <input
                type="text"
                value={username}
                onChange={(e) => { setUsername(e.target.value); setError(""); }}
                onFocus={() => setFocused("username")}
                onBlur={() => setFocused(null)}
                placeholder="用户名"
                autoFocus
                style={fieldStyle("username", { marginBottom: 12 })}
              />
              <input
                type="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(""); }}
                onFocus={() => setFocused("password")}
                onBlur={() => setFocused(null)}
                onKeyDown={(e) => { if (e.key === "Enter") handlePasswordLogin(); }}
                placeholder="密码"
                style={fieldStyle("password")}
              />

              {/* Error slot */}
              <div style={{ minHeight: 18, marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {error && (
                  <p style={{ fontSize: 12, color: "#ff6b6b", textAlign: "center", margin: 0 }}>{error}</p>
                )}
              </div>

              <button
                onClick={handlePasswordLogin}
                disabled={loading || !username.trim() || !password}
                onMouseEnter={() => setCtaHover(true)}
                onMouseLeave={() => setCtaHover(false)}
                style={{
                  width: "100%", padding: 16, borderRadius: 12, border: "none",
                  marginTop: 20, fontSize: 16, fontWeight: 700, letterSpacing: 4,
                  color: "#fff", fontFamily: FONT,
                  transition: "opacity 0.2s, transform 0.1s, box-shadow 0.2s",
                  cursor: loading || !username.trim() || !password ? "default" : "pointer",
                  background: loading || !username.trim() || !password
                    ? "rgba(var(--et-accent-rgb),0.25)"
                    : "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))",
                  boxShadow: loading || !username.trim() || !password
                    ? "none"
                    : (ctaHover ? "0 8px 26px rgba(var(--et-accent-rgb),0.45)" : "0 6px 20px rgba(var(--et-accent-rgb),0.35)"),
                  transform: !(loading || !username.trim() || !password) && ctaHover ? "translateY(-1px)" : "none",
                }}
              >
                {loading ? "验证中..." : "进入平台"}
              </button>

              <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.25)", textAlign: "center", margin: "14px 0 0" }}>
                管理员入口
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {/* Phone */}
              <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                <div style={{
                  ...inputBase, width: 62, flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14, color: "rgba(var(--et-ink-rgb),0.65)",
                }}>
                  +86
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={handlePhoneInput}
                  onFocus={() => setFocused("phone")}
                  onBlur={() => setFocused(null)}
                  placeholder="请输入手机号"
                  maxLength={11}
                  autoFocus
                  style={fieldStyle("phone", { flex: 1 })}
                />
              </div>

              {/* Code + send */}
              <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                <input
                  type="text"
                  value={code}
                  onChange={handleCodeInput}
                  onFocus={() => setFocused("code")}
                  onBlur={() => setFocused(null)}
                  placeholder="请输入验证码"
                  maxLength={6}
                  style={fieldStyle("code", { flex: 1 })}
                />
                <button
                  onClick={handleSendCode}
                  disabled={!canSend}
                  style={{
                    width: 128, flexShrink: 0, padding: "15px 0",
                    borderRadius: 12, fontSize: 14, fontWeight: 600,
                    fontFamily: FONT, transition: "all 0.2s",
                    cursor: canSend ? "pointer" : "default",
                    background: canSend ? "rgba(var(--et-accent-rgb),0.14)" : BG,
                    border: canSend ? "1px solid rgba(var(--et-accent-rgb),0.32)" : "1px solid rgba(var(--et-ink-rgb),0.08)",
                    color: canSend ? PURPLE_LITE : "rgba(var(--et-ink-rgb),0.3)",
                  }}
                >
                  {loading && countdown === 0 ? "发送中…" : countdown > 0 ? `重新获取(${countdown}s)` : "获取验证码"}
                </button>
              </div>

              {/* Invite code */}
              <div style={{ position: "relative", marginTop: 0 }}>
                <span style={{
                  position: "absolute", top: -8, left: 12, zIndex: 1,
                  fontSize: 11, color: "rgba(var(--et-ink-rgb),0.4)",
                  background: CARD, padding: "0 6px",
                }}>
                  邀请码（选填）
                </span>
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  onFocus={() => setFocused("invite")}
                  onBlur={() => setFocused(null)}
                  placeholder="请输入邀请码"
                  style={fieldStyle("invite")}
                />
              </div>

              {/* Agreement */}
              <label style={{
                display: "flex", alignItems: "center", gap: 8,
                fontSize: 12, color: "rgba(var(--et-ink-rgb),0.5)", cursor: "pointer", marginTop: 16,
              }}>
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => { setAgreed(e.target.checked); setError(""); }}
                  style={{ accentColor: PURPLE, width: 15, height: 15, cursor: "pointer" }}
                />
                <span>
                  我已阅读并同意{" "}
                  <span style={{ color: PURPLE_LITE, cursor: "pointer" }}>用户协议</span>
                  {" "}和{" "}
                  <span style={{ color: PURPLE_LITE, cursor: "pointer" }}>隐私政策</span>
                </span>
              </label>

              {/* Error / Success — fixed-height slot to avoid jump */}
              <div style={{ minHeight: 18, marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {error && (
                  <p style={{ fontSize: 12, color: "#ff6b6b", textAlign: "center", margin: 0 }}>{error}</p>
                )}
                {!error && successMsg && (
                  <p style={{ fontSize: 12, color: "#4ade80", textAlign: "center", margin: 0 }}>{successMsg}</p>
                )}
              </div>

              {/* Submit */}
              <button
                onClick={handleLogin}
                disabled={!canLogin}
                onMouseEnter={() => setCtaHover(true)}
                onMouseLeave={() => setCtaHover(false)}
                style={{
                  width: "100%", padding: 16, borderRadius: 12, border: "none",
                  marginTop: 20, fontSize: 16, fontWeight: 700, letterSpacing: 4,
                  color: "#fff", fontFamily: FONT,
                  transition: "opacity 0.2s, transform 0.1s, box-shadow 0.2s",
                  cursor: canLogin ? "pointer" : "default",
                  background: canLogin ? "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))" : "rgba(var(--et-accent-rgb),0.25)",
                  boxShadow: canLogin
                    ? (ctaHover ? "0 8px 26px rgba(var(--et-accent-rgb),0.45)" : "0 6px 20px rgba(var(--et-accent-rgb),0.35)")
                    : "none",
                  transform: canLogin && ctaHover ? "translateY(-1px)" : "none",
                }}
              >
                {loading ? "登录中..." : "登 录"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
