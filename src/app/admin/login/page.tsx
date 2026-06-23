"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BG, CARD, PURPLE_LITE, FONT, MUTED, BORDER } from "@/components/Admin/ui";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErr("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error || "登录失败");
        setLoading(false);
        return;
      }
      router.push("/admin");
    } catch {
      setErr("网络异常，请重试");
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100dvh",
        background: BG,
        backgroundImage: "radial-gradient(50% 40% at 50% 25%, var(--et-accent-glow), transparent 70%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: FONT,
        padding: 24,
      }}
    >
      <form
        onSubmit={submit}
        style={{
          width: "min(400px, 92vw)",
          background: CARD,
          border: "1px solid var(--et-border)",
          borderRadius: 22,
          padding: "38px 34px",
          boxShadow: "0 28px 80px rgba(0,0,0,0.55)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 26 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 11,
              background: "var(--et-accent-gradient)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 20,
              color: "#fff",
            }}
          >
            E
          </div>
          <div>
            <h1 style={{ fontSize: 19, fontWeight: 800, color: "var(--et-text)", margin: 0 }}>ENGINTEL 控制台</h1>
            <p style={{ fontSize: 12, color: MUTED, margin: "4px 0 0" }}>管理员登录</p>
          </div>
        </div>

        <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 7 }}>用户名</label>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          style={{
            width: "100%",
            padding: "11px 13px",
            borderRadius: 11,
            background: "var(--et-surface-3)",
            border: BORDER,
            color: "var(--et-text)",
            fontSize: 14,
            fontFamily: FONT,
            outline: "none",
            marginBottom: 16,
            boxSizing: "border-box",
          }}
        />

        <label style={{ fontSize: 12, color: MUTED, display: "block", marginBottom: 7 }}>密码</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          autoFocus
          style={{
            width: "100%",
            padding: "11px 13px",
            borderRadius: 11,
            background: "var(--et-surface-3)",
            border: BORDER,
            color: "var(--et-text)",
            fontSize: 14,
            fontFamily: FONT,
            outline: "none",
            marginBottom: 18,
            boxSizing: "border-box",
          }}
        />

        {err && (
          <p style={{ fontSize: 13, color: "#ff6b6b", margin: "0 0 16px" }}>{err}</p>
        )}

        <button
          type="submit"
          disabled={loading || !password}
          style={{
            width: "100%",
            padding: 13,
            borderRadius: 12,
            border: "none",
            background: loading || !password ? "var(--et-surface-3)" : "var(--et-accent)",
            color: loading || !password ? "var(--et-text-subtle)" : "#fff",
            fontSize: 15,
            fontWeight: 700,
            fontFamily: FONT,
            cursor: loading || !password ? "not-allowed" : "pointer",
          }}
        >
          {loading ? "登录中…" : "登录"}
        </button>

        <p style={{ fontSize: 11, color: MUTED, textAlign: "center", margin: "18px 0 0", opacity: 0.7 }}>
          仅限授权管理员访问
        </p>
      </form>
    </div>
  );
}
