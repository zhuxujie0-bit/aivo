"use client";
import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n, useTheme } from "@/components/uiPrefs";

// ── Carousel ──────────────────────────────────────────────────────────────────

const CAROUSEL_IMAGES = [
  "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-01-13/0f4f087d38cc47db99f810d9b19a41f4.png",
  "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-01-13/734f02932a504427af4674421d2086d8.png",
  "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-01-13/deb939fc580d435b8d56c5f61e9bf6df.png",
];

// Purple brand gradient — locked palette (#6B4EFF → #9B6BFF), unchanged in both themes.
const BRAND_GRADIENT = "linear-gradient(135deg, #6B4EFF, #9B6BFF)";

// ── Component ─────────────────────────────────────────────────────────────────

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const { tokens, mode } = useTheme();

  // Tab
  const [activeTab, setActiveTab] = useState<"wechat" | "phone" | "password">("phone");
  // Password (access-code) login — unchanged auth path (/api/auth)
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  // Carousel
  const [carouselIdx, setCarouselIdx] = useState(0);
  const carouselTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Phone-OTP form
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Theme-aware styles (rebuilt per render so light/dark both read correctly).
  const inputBase: React.CSSProperties = {
    width: "100%",
    padding: "14px 16px",
    borderRadius: 10,
    border: `1px solid ${tokens.borderAlpha(0.12)}`,
    background: tokens.inset,
    color: tokens.text,
    fontSize: 15,
    outline: "none",
    boxSizing: "border-box",
    fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
  };
  const tabStyle = (active: boolean): React.CSSProperties => ({
    flex: 1,
    padding: "12px 0",
    border: "none",
    background: "none",
    color: active ? tokens.text : tokens.textAlpha(0.4),
    fontSize: 15,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "'Noto Sans SC', sans-serif",
    borderBottom: `2px solid ${active ? tokens.accent : "transparent"}`,
    transition: "color 0.2s, border-color 0.2s",
  });

  // ── Carousel auto-play ────────────────────────────────────────────────────
  useEffect(() => {
    carouselTimer.current = setInterval(() => {
      setCarouselIdx((prev) => (prev + 1) % CAROUSEL_IMAGES.length);
    }, 3000);
    return () => { if (carouselTimer.current) clearInterval(carouselTimer.current); };
  }, []);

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

  // ── Send code → POST /api/sms/send ────────────────────────────────────────
  const handleSendCode = async () => {
    setError("");
    setSuccessMsg("");
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setError(t("请输入正确的手机号", "Please enter a valid phone number"));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      if (res.ok) {
        setCountdown(60);
        setSuccessMsg(t("验证码已发送", "Code sent"));
      } else if (res.status === 429) {
        // Honour the 60s cooldown; never tick the hourly cap (retryAfter 3600).
        const data = await res.json().catch(() => ({}));
        const retry = Math.min(Number(data?.retryAfter) || 60, 60);
        setCountdown(retry);
        setError(t("请求过于频繁，请稍后再试", "Too many requests, please try again later"));
      } else if (res.status === 400) {
        setError(t("请输入正确的手机号", "Please enter a valid phone number"));
      } else {
        setError(t("验证码发送失败，请稍后再试", "Failed to send code, please try again"));
      }
    } catch {
      setError(t("网络异常，请稍后重试", "Network error, please try again"));
    }
    setLoading(false);
  };

  // ── Phone-OTP login → POST /api/sms/verify ────────────────────────────────
  const handleLogin = async () => {
    setError("");
    if (phone.trim().length !== 11 || code.trim().length !== 6) {
      setError(t("请填写手机号和验证码", "Please enter your phone number and code"));
      return;
    }
    if (!agreed) {
      setError(t("请先同意用户协议和隐私政策", "Please agree to the Terms and Privacy Policy"));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/sms/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), code: code.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        const redirect = searchParams.get("redirect");
        const dest = redirect?.startsWith("/") ? redirect : "/agent/inspiration";
        router.push(dest);
        return;
      }
      // Failure → clear the entered code and surface a localized error.
      setCode("");
      if (res.status === 400) {
        setError(t("请填写手机号和验证码", "Please enter your phone number and code"));
      } else if (res.status === 401) {
        setError(t("验证码错误或已过期", "Code is incorrect or expired"));
      } else {
        setError(t("登录失败，请稍后再试", "Login failed, please try again"));
      }
    } catch {
      setError(t("网络异常，请稍后重试", "Network error, please try again"));
    }
    setLoading(false);
  };

  // ── Access-code (password) login — unchanged auth path ────────────────────
  const handlePasswordLogin = async () => {
    setError("");
    if (!username || !password) {
      setError(t("请输入用户名和密码", "Please enter username and password"));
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
        const redirect = searchParams.get("redirect");
        const dest = redirect?.startsWith("/") ? redirect : "/agent/inspiration";
        router.push(dest);
      } else {
        setError(data.error || t("用户名或密码错误", "Incorrect username or password"));
      }
    } catch {
      setError(t("网络异常，请稍后重试", "Network error, please try again"));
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

  return (
    <div style={{
      minHeight: "100dvh", background: tokens.bg,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
      padding: "20px",
    }}>
      <div style={{
        width: 420, maxWidth: "100%",
        background: tokens.card,
        border: `1px solid ${tokens.borderAlpha(0.12)}`,
        borderRadius: 18,
        boxShadow: mode === "light"
          ? "0 20px 60px rgba(26,26,46,0.18)"
          : "0 20px 60px rgba(0,0,0,0.55)",
        overflow: "hidden",
      }}>
        {/* Carousel */}
        <div style={{
          position: "relative", width: "100%", height: 220,
          overflow: "hidden", borderRadius: "18px 18px 0 0",
        }}>
          {CAROUSEL_IMAGES.map((url, i) => (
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
          <div style={{
            position: "absolute", inset: 0,
            background: `linear-gradient(to bottom, transparent 60%, ${tokens.card} 100%)`,
          }} />
          {/* Dots */}
          <div style={{
            position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)",
            display: "flex", gap: 6,
          }}>
            {CAROUSEL_IMAGES.map((_, i) => (
              <button
                key={i}
                onClick={() => setCarouselIdx(i)}
                aria-label={`${i + 1}`}
                style={{
                  width: i === carouselIdx ? 20 : 8, height: 8,
                  borderRadius: 4, border: "none",
                  background: i === carouselIdx ? tokens.accent : "rgba(255,255,255,0.35)",
                  cursor: "pointer", transition: "all 0.3s",
                }}
              />
            ))}
          </div>
          {/* Title */}
          <div style={{
            position: "absolute", bottom: 40, left: 0, right: 0, textAlign: "center",
          }}>
            <h2 style={{ color: "#fff", fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: 1 }}>
              {t("欢迎登录", "Welcome back")}
            </h2>
            <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 13, margin: "4px 0 0" }}>
              {t("开启您的 AI 创作之旅", "Start your AI creation journey")}
            </p>
          </div>
        </div>

        {/* Content */}
        <div style={{ padding: "28px 32px 36px" }}>
          {/* Brand lockup — full ENGINTEL logo, soft purple glow + one-time fade-up */}
          <div style={{ position: "relative", textAlign: "center", marginBottom: 26 }}>
            <div style={{
              position: "absolute", inset: "-40px -20px -10px",
              background: "radial-gradient(60% 60% at 50% 38%, rgba(107,78,255,0.18) 0%, rgba(107,78,255,0) 70%)",
              pointerEvents: "none",
            }} />
            <img
              src={mode === "light" ? "/brand/engintel-logo-light.png" : "/brand/engintel-logo-dark.png"}
              alt="ENGINTEL"
              style={{
                position: "relative",
                width: 188, maxWidth: "62%", height: "auto",
                display: "block", margin: "0 auto",
                animation: "brandFadeUp 0.5s ease-out both",
              }}
            />
          </div>

          {/* Tabs */}
          <div style={{ display: "flex", marginBottom: 24 }}>
            <button onClick={() => { setActiveTab("wechat"); setError(""); }} style={tabStyle(activeTab === "wechat")}>
              {t("微信扫码", "WeChat")}
            </button>
            <button onClick={() => { setActiveTab("phone"); setError(""); }} style={tabStyle(activeTab === "phone")}>
              {t("验证码登录", "SMS login")}
            </button>
            <button onClick={() => { setActiveTab("password"); setError(""); }} style={tabStyle(activeTab === "password")}>
              {t("密码登录", "Access code")}
            </button>
          </div>

          {activeTab === "wechat" ? (
            <div style={{
              display: "flex", flexDirection: "column", alignItems: "center",
              gap: 16, padding: "20px 0",
            }}>
              <div style={{
                width: 180, height: 180, background: "#fff", borderRadius: 12,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <img
                  src="/wechat-qr.png"
                  alt={t("微信公众号二维码", "WeChat official account QR code")}
                  width={152}
                  height={152}
                  style={{ width: 152, height: 152, borderRadius: 6, display: "block" }}
                />
              </div>
              <p style={{ color: tokens.text, fontSize: 14, fontWeight: 600, margin: 0 }}>
                {t("请使用微信扫码关注公众号", "Scan with WeChat to follow our account")}
              </p>
              <p style={{ color: tokens.textAlpha(0.45), fontSize: 12, margin: 0, textAlign: "center" }}>
                {t("扫码关注后自动登录，首次需绑定手机号", "Auto sign-in after following; bind your phone on first use")}
              </p>
            </div>
          ) : activeTab === "password" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <input
                type="text" value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder={t("用户名", "Username")} autoFocus
                style={inputBase}
              />
              <input
                type="password" value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={t("密码", "Password")}
                style={inputBase}
                onKeyDown={e => { if (e.key === "Enter") handlePasswordLogin(); }}
              />

              {error && (
                <p style={{ fontSize: 12, color: tokens.danger, textAlign: "center", margin: 0 }}>{error}</p>
              )}

              <button
                onClick={handlePasswordLogin}
                disabled={loading || !username || !password}
                style={{
                  width: "100%", padding: "14px", borderRadius: 10, border: "none", marginTop: 4,
                  background: loading || !username || !password
                    ? "rgba(107,78,255,0.3)"
                    : BRAND_GRADIENT,
                  color: "#fff", fontSize: 16, fontWeight: 700,
                  cursor: loading || !username || !password ? "default" : "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                {loading ? t("验证中...", "Verifying...") : t("进入平台", "Enter platform")}
              </button>

              <p style={{ fontSize: 12, color: tokens.textAlpha(0.2), textAlign: "center", margin: 0 }}>
                {t("管理员入口", "Admin entrance")}
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* Phone */}
              <div style={{ display: "flex", gap: 10 }}>
                <div style={{
                  ...inputBase, width: 64, flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14, color: tokens.textAlpha(0.6),
                }}>+86</div>
                <input
                  type="tel" value={phone} onChange={handlePhoneInput}
                  placeholder={t("请输入手机号", "Phone number")} maxLength={11} autoFocus
                  style={{ ...inputBase, flex: 1 }}
                />
              </div>

              {/* Code */}
              <div style={{ display: "flex", gap: 10 }}>
                <input
                  type="text" inputMode="numeric" value={code} onChange={handleCodeInput}
                  placeholder={t("请输入验证码", "Verification code")} maxLength={6}
                  style={{ ...inputBase, flex: 1 }}
                  onKeyDown={e => { if (e.key === "Enter" && canLogin) handleLogin(); }}
                />
                <button
                  onClick={handleSendCode} disabled={!canSend}
                  style={{
                    width: 118, flexShrink: 0, padding: "13px 0",
                    borderRadius: 10, border: "1px solid rgba(107,78,255,0.3)",
                    background: canSend ? "rgba(107,78,255,0.15)" : tokens.textAlpha(0.04),
                    color: canSend ? tokens.accentSoft : tokens.textAlpha(0.3),
                    fontSize: 14, fontWeight: 600, cursor: canSend ? "pointer" : "default",
                    fontFamily: "'Noto Sans SC', sans-serif",
                  }}
                >
                  {countdown > 0
                    ? t(`${countdown}s后重试`, `Resend ${countdown}s`)
                    : t("获取验证码", "Get code")}
                </button>
              </div>

              {/* Invite code (optional, display only) */}
              <div style={{ position: "relative" }}>
                <span style={{
                  position: "absolute", top: -8, left: 10,
                  fontSize: 11, color: tokens.textAlpha(0.35),
                  background: tokens.card, padding: "0 6px",
                }}>
                  {t("邀请码（选填）", "Invite code (optional)")}
                </span>
                <input
                  type="text" value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder={t("请输入邀请码", "Enter invite code")} style={{ ...inputBase }}
                />
              </div>

              {/* Agreement */}
              <label style={{
                display: "flex", alignItems: "center", gap: 8,
                fontSize: 12, color: tokens.textAlpha(0.5), cursor: "pointer",
              }}>
                <input
                  type="checkbox" checked={agreed}
                  onChange={(e) => { setAgreed(e.target.checked); setError(""); }}
                  style={{ accentColor: "#6B4EFF", width: 15, height: 15, cursor: "pointer", flexShrink: 0 }}
                />
                <span>
                  {t("我已阅读并同意", "I have read and agree to the")}{" "}
                  <span style={{ color: tokens.accentSoft, cursor: "pointer" }}>{t("用户协议", "Terms")}</span>
                  {t(" 和 ", " and ")}
                  <span style={{ color: tokens.accentSoft, cursor: "pointer" }}>{t("隐私政策", "Privacy Policy")}</span>
                </span>
              </label>

              {error && (
                <p style={{ fontSize: 12, color: tokens.danger, textAlign: "center", margin: 0 }}>{error}</p>
              )}
              {successMsg && !error && (
                <p style={{ fontSize: 12, color: tokens.accentSoft, textAlign: "center", margin: 0 }}>{successMsg}</p>
              )}

              <button
                onClick={handleLogin} disabled={!canLogin}
                style={{
                  width: "100%", padding: "14px", borderRadius: 10, border: "none", marginTop: 4,
                  background: canLogin ? BRAND_GRADIENT : "rgba(107,78,255,0.25)",
                  color: "#fff", fontSize: 16, fontWeight: 700,
                  cursor: canLogin ? "pointer" : "default",
                  fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: 4,
                }}
              >
                {loading ? t("登录中...", "Signing in...") : t("登 录", "Log In")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
