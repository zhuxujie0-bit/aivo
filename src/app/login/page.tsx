"use client";
import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LogoMark } from "@/components/Logo";

// ── Carousel ──────────────────────────────────────────────────────────────────

const CAROUSEL_IMAGES = [
  "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-01-13/0f4f087d38cc47db99f810d9b19a41f4.png",
  "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-01-13/734f02932a504427af4674421d2086d8.png",
  "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-01-13/deb939fc580d435b8d56c5f61e9bf6df.png",
];

// ── Styles ────────────────────────────────────────────────────────────────────

const inputBase: React.CSSProperties = {
  width: "100%",
  padding: "14px 16px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.05)",
  color: "#fff",
  fontSize: 15,
  outline: "none",
  boxSizing: "border-box",
  fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
};

const tabBase: React.CSSProperties = {
  flex: 1,
  padding: "12px 0",
  border: "none",
  background: "none",
  color: "rgba(255,255,255,0.4)",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "'Noto Sans SC', sans-serif",
  borderBottom: "2px solid transparent",
  transition: "color 0.2s, border-color 0.2s",
};

// ── Component ─────────────────────────────────────────────────────────────────

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Tab
  const [activeTab, setActiveTab] = useState<"wechat" | "phone" | "password">("phone");
  // Password login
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

  // ── Send code ────────────────────────────────────────────────────────────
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

  // ── Login ────────────────────────────────────────────────────────────────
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
        body: JSON.stringify({ phone: phone.trim(), code: code.trim(), agreeTerms: agreed }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        const redirect = searchParams.get("redirect");
        const dest = redirect?.startsWith("/") ? redirect : "/agent/inspiration";
        router.push(dest);
      } else {
        setError(data.error || "登录失败");
      }
    } catch {
      setError("网络异常，请稍后重试");
    }
    setLoading(false);
  };

  // ── Password login (legacy admin) ───────────────────────────────────────
  const handlePasswordLogin = async () => {
    setError("");
    if (!username || !password) {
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
        const redirect = searchParams.get("redirect");
        const dest = redirect?.startsWith("/") ? redirect : "/agent/inspiration";
        router.push(dest);
      } else {
        setError(data.error || "用户名或密码错误");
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
  const canLogin = phone.trim().length === 11 && code.trim().length >= 4 && agreed && !loading;

  return (
    <div style={{
      minHeight: "100dvh", background: "#0d0d1a",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
      padding: "20px",
    }}>
      <div style={{
        width: 420, maxWidth: "100%",
        background: "#161622",
        border: "1px solid rgba(107,78,255,0.2)",
        borderRadius: 18,
        boxShadow: "0 20px 60px rgba(0,0,0,0.55)",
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
            background: "linear-gradient(to bottom, transparent 60%, #161622 100%)",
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
                style={{
                  width: i === carouselIdx ? 20 : 8, height: 8,
                  borderRadius: 4, border: "none",
                  background: i === carouselIdx ? "#6B4EFF" : "rgba(255,255,255,0.35)",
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
              欢迎登录
            </h2>
            <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 13, margin: "4px 0 0" }}>
              开启您的 AI 创作之旅
            </p>
          </div>
        </div>

        {/* Content */}
        <div style={{ padding: "28px 32px 36px" }}>
          {/* Logo */}
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <div style={{
              display: "inline-block", filter: "drop-shadow(0 0 18px rgba(107,78,255,0.4))",
            }}>
              <LogoMark size={40} />
            </div>
          </div>

          {/* Tabs */}
          <div style={{ display: "flex", marginBottom: 24 }}>
            <button
              onClick={() => setActiveTab("wechat")}
              style={{
                ...tabBase,
                color: activeTab === "wechat" ? "#fff" : "rgba(255,255,255,0.4)",
                borderBottomColor: activeTab === "wechat" ? "#6B4EFF" : "transparent",
              }}
            >
              微信扫码
            </button>
            <button
              onClick={() => setActiveTab("phone")}
              style={{
                ...tabBase,
                color: activeTab === "phone" ? "#fff" : "rgba(255,255,255,0.4)",
                borderBottomColor: activeTab === "phone" ? "#6B4EFF" : "transparent",
              }}
            >
              验证码登录
            </button>
            <button
              onClick={() => { setActiveTab("password"); setError(""); }}
              style={{
                ...tabBase,
                color: activeTab === "password" ? "#fff" : "rgba(255,255,255,0.4)",
                borderBottomColor: activeTab === "password" ? "#6B4EFF" : "transparent",
              }}
            >
              密码登录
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
                <div style={{
                  width: 140, height: 140,
                  background: "repeating-conic-gradient(#888 0% 25%, #fff 0% 50%) 0 0 / 8px 8px",
                  borderRadius: 6,
                }} />
              </div>
              <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, margin: 0 }}>
                微信扫码登录，敬请期待
              </p>
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12, margin: 0 }}>
                请先使用验证码登录
              </p>
            </div>
          ) : activeTab === "password" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <input
                type="text" value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="用户名" autoFocus
                style={inputBase}
              />
              <input
                type="password" value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="密码"
                style={inputBase}
                onKeyDown={e => { if (e.key === "Enter") handlePasswordLogin(); }}
              />

              {error && (
                <p style={{ fontSize: 12, color: "#ff6b6b", textAlign: "center", margin: 0 }}>{error}</p>
              )}

              <button
                onClick={handlePasswordLogin}
                disabled={loading || !username || !password}
                style={{
                  width: "100%", padding: "14px", borderRadius: 10, border: "none", marginTop: 4,
                  background: loading || !username || !password
                    ? "rgba(107,78,255,0.3)"
                    : "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
                  color: "#fff", fontSize: 16, fontWeight: 700,
                  cursor: loading || !username || !password ? "default" : "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                {loading ? "验证中..." : "进入平台"}
              </button>

              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.2)", textAlign: "center", margin: 0 }}>
                管理员入口
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* Phone */}
              <div style={{ display: "flex", gap: 10 }}>
                <div style={{
                  ...inputBase, width: 64, flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14, color: "rgba(255,255,255,0.6)",
                }}>+86</div>
                <input
                  type="tel" value={phone} onChange={handlePhoneInput}
                  placeholder="请输入手机号" maxLength={11} autoFocus
                  style={{ ...inputBase, flex: 1 }}
                />
              </div>

              {/* Code */}
              <div style={{ display: "flex", gap: 10 }}>
                <input
                  type="text" value={code} onChange={handleCodeInput}
                  placeholder="请输入验证码" maxLength={6}
                  style={{ ...inputBase, flex: 1 }}
                />
                <button
                  onClick={handleSendCode} disabled={!canSend}
                  style={{
                    width: 120, flexShrink: 0, padding: "13px 0",
                    borderRadius: 10, border: "1px solid rgba(107,78,255,0.3)",
                    background: canSend ? "rgba(107,78,255,0.15)" : "rgba(255,255,255,0.04)",
                    color: canSend ? "#9B6BFF" : "rgba(255,255,255,0.3)",
                    fontSize: 14, fontWeight: 600, cursor: canSend ? "pointer" : "default",
                    fontFamily: "'Noto Sans SC', sans-serif",
                  }}
                >
                  {countdown > 0 ? `${countdown}s后重试` : "获取验证码"}
                </button>
              </div>

              {/* Invite code */}
              <div style={{ position: "relative" }}>
                <span style={{
                  position: "absolute", top: -8, left: 10,
                  fontSize: 11, color: "rgba(255,255,255,0.35)",
                  background: "#161622", padding: "0 6px",
                }}>
                  邀请码（选填）
                </span>
                <input
                  type="text" value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="请输入邀请码" style={{ ...inputBase }}
                />
              </div>

              {/* Agreement */}
              <label style={{
                display: "flex", alignItems: "center", gap: 8,
                fontSize: 12, color: "rgba(255,255,255,0.5)", cursor: "pointer",
              }}>
                <input
                  type="checkbox" checked={agreed}
                  onChange={(e) => { setAgreed(e.target.checked); setError(""); }}
                  style={{ accentColor: "#6B4EFF", width: 15, height: 15, cursor: "pointer" }}
                />
                <span>
                  我已阅读并同意 <span style={{ color: "#9B6BFF", cursor: "pointer" }}>用户协议</span> 和 <span style={{ color: "#9B6BFF", cursor: "pointer" }}>隐私政策</span>
                </span>
              </label>

              {error && (
                <p style={{ fontSize: 12, color: "#ff6b6b", textAlign: "center", margin: 0 }}>{error}</p>
              )}
              {successMsg && (
                <p style={{ fontSize: 12, color: "#4ade80", textAlign: "center", margin: 0 }}>{successMsg}</p>
              )}

              <button
                onClick={handleLogin} disabled={!canLogin}
                style={{
                  width: "100%", padding: "14px", borderRadius: 10, border: "none", marginTop: 4,
                  background: canLogin
                    ? "linear-gradient(135deg, #6B4EFF, #9B6BFF)"
                    : "rgba(107,78,255,0.25)",
                  color: "#fff", fontSize: 16, fontWeight: 700,
                  cursor: canLogin ? "pointer" : "default",
                  fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: 4,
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

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
