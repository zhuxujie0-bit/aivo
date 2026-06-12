"use client";

import { useState, useRef, useCallback, useEffect } from "react";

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
  open: boolean;
  onClose: () => void;
  onLogin: (user: LoginUser) => void;
}

// ── Brand lock ────────────────────────────────────────────────────────────────
const BG = "#0d0d1a";
const CARD = "#1a1a2e";
const PURPLE = "#6B4EFF";
const PURPLE_LITE = "#9B6BFF";
const FONT = "'Noto Sans SC', 'PingFang SC', sans-serif";

// ── Carousel images ───────────────────────────────────────────────────────────
// 使用本站 public/gallery 占位素材；graphic-designer 后续提供 v2-login-hero-* 时替换。
const CAROUSEL_IMAGES = [
  "/gallery/serum-1.jpg",
  "/gallery/serum-2.jpg",
  "/gallery/ginseng.jpg",
];

// ── Styles ────────────────────────────────────────────────────────────────────

const inputBase: React.CSSProperties = {
  width: "100%",
  padding: "15px 16px",
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.1)",
  background: BG,
  color: "#fff",
  fontSize: 15,
  outline: "none",
  boxSizing: "border-box",
  fontFamily: FONT,
  transition: "border-color 0.2s, box-shadow 0.2s",
};

const FOCUS_STYLE: React.CSSProperties = {
  borderColor: PURPLE,
  boxShadow: "0 0 0 3px rgba(107,78,255,0.15)",
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function LoginModal({ open, onClose, onLogin }: LoginModalProps) {
  // Tab
  const [activeTab, setActiveTab] = useState<"wechat" | "phone">("phone");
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

  // ── Narrow-viewport detection ──────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    const check = () => setNarrow(window.innerWidth < 720);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [open]);

  // ── Carousel auto-play ────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    carouselTimer.current = setInterval(() => {
      setCarouselIdx((prev) => (prev + 1) % CAROUSEL_IMAGES.length);
    }, 5000);
    return () => { if (carouselTimer.current) clearInterval(carouselTimer.current); };
  }, [open]);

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
  }, []);

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSendCode = async () => {
    setError("");
    setSuccessMsg("");
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setError("请输入有效的手机号");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setCountdown(60);
        setSuccessMsg(data.message || "验证码已发送");
      } else {
        setError(data.error || "发送失败");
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
      const res = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          code: code.trim(),
          agreeTerms: agreed,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onLogin(data.user);
        handleClose();
      } else {
        setError(data.error || "登录失败");
      }
    } catch {
      setError("网络异常，请稍后重试");
    }
    setLoading(false);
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

  // ── Keyboard submit ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
      if (e.key === "Enter" && canLogin) handleLogin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canLogin]);

  if (!open) return null;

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
        position: "fixed", inset: 0, zIndex: 999,
        background: "rgba(0,0,0,0.65)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: FONT,
        padding: 16,
      }}
      onClick={handleClose}
    >
      {/* Split card */}
      <div
        style={{
          width: showCarousel ? "min(790px, 94vw)" : "min(440px, 94vw)",
          maxHeight: "92dvh",
          background: CARD,
          border: "1px solid rgba(107,78,255,0.18)",
          borderRadius: showCarousel ? 30 : 24,
          boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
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
              <div style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", marginTop: 10 }}>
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
                    background: i === carouselIdx ? PURPLE : "rgba(255,255,255,0.35)",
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
          {/* Close */}
          <button
            onClick={handleClose}
            aria-label="关闭"
            style={{
              position: "absolute", top: 18, right: 18,
              width: 30, height: 30, borderRadius: "50%",
              background: BG, border: "1px solid rgba(255,255,255,0.1)",
              color: "rgba(255,255,255,0.6)", fontSize: 16, lineHeight: 1,
              cursor: "pointer", padding: 0,
            }}
          >
            ×
          </button>

          {/* Incentive pill */}
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 8, alignSelf: "flex-start",
            padding: "7px 14px", borderRadius: 999,
            background: "rgba(107,78,255,0.12)", border: "1px solid rgba(107,78,255,0.28)",
            marginBottom: 22,
          }}>
            <span style={{ color: PURPLE, fontSize: 13 }}>✦</span>
            <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.82)" }}>
              新用户登录即领 <span style={{ color: PURPLE, fontWeight: 700 }}>100 算力</span>
            </span>
          </div>

          {/* Welcome title */}
          <div style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: "#fff", margin: 0, letterSpacing: "0.5px" }}>
              欢迎登录
            </h2>
            <p style={{ fontSize: 14, color: "rgba(255,255,255,0.55)", margin: "8px 0 0" }}>
              开启您的 AI 创作之旅
            </p>
          </div>

          {/* Segmented tabs */}
          <div style={{
            display: "flex", padding: 4, borderRadius: 12,
            background: BG, border: "1px solid rgba(255,255,255,0.07)", marginBottom: 24,
          }}>
            {([["wechat", "微信扫码"], ["phone", "验证码登录"]] as const).map(([key, label]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  style={{
                    flex: 1, padding: "10px 0", borderRadius: 9,
                    fontSize: 14, fontWeight: 600, cursor: "pointer", border: "none",
                    transition: "all 0.2s", fontFamily: FONT,
                    background: active ? PURPLE : "transparent",
                    color: active ? "#fff" : "rgba(255,255,255,0.5)",
                    boxShadow: active ? "0 2px 10px rgba(107,78,255,0.35)" : "none",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Tab content */}
          {activeTab === "wechat" ? (
            <div style={{
              padding: "32px 0", display: "flex", flexDirection: "column",
              alignItems: "center", gap: 16,
            }}>
              <div style={{
                width: 172, height: 172, borderRadius: 16,
                background: BG, border: "1px dashed rgba(107,78,255,0.35)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <svg width="56" height="56" viewBox="0 0 24 24" fill="none"
                  stroke="rgba(255,255,255,0.25)" strokeWidth="1.6">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </div>
              <p style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", margin: 0 }}>
                微信扫码登录即将上线
              </p>
              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.3)", margin: 0 }}>
                请先使用验证码登录
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {/* Phone */}
              <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                <div style={{
                  ...inputBase, width: 62, flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14, color: "rgba(255,255,255,0.65)",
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
                    background: canSend ? "rgba(107,78,255,0.14)" : BG,
                    border: canSend ? "1px solid rgba(107,78,255,0.32)" : "1px solid rgba(255,255,255,0.08)",
                    color: canSend ? PURPLE_LITE : "rgba(255,255,255,0.3)",
                  }}
                >
                  {countdown > 0 ? `${countdown}s后重试` : "获取验证码"}
                </button>
              </div>

              {/* Invite code */}
              <div style={{ position: "relative", marginTop: 0 }}>
                <span style={{
                  position: "absolute", top: -8, left: 12, zIndex: 1,
                  fontSize: 11, color: "rgba(255,255,255,0.4)",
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
                fontSize: 12, color: "rgba(255,255,255,0.5)", cursor: "pointer", marginTop: 16,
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
                  background: canLogin ? "linear-gradient(135deg, #6B4EFF, #9B6BFF)" : "rgba(107,78,255,0.25)",
                  boxShadow: canLogin
                    ? (ctaHover ? "0 8px 26px rgba(107,78,255,0.45)" : "0 6px 20px rgba(107,78,255,0.35)")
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
