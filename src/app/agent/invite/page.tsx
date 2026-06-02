"use client";

import Link from "next/link";
import { useState } from "react";

const INVITE_URL = "https://www.szyqai.com/#/login?inviteCode=SZYQAI8";
const QR_URL = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(INVITE_URL)}`;
const QR_DOWNLOAD_URL = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(INVITE_URL)}`;

export default function InvitePage() {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);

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
    <div style={{ minHeight: "100vh", background: "#0d0d1a", padding: "0 0 60px" }}>
      {/* Top Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "16px 24px",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
        }}
      >
        <Link href="/agent/inspiration" style={{ textDecoration: "none" }}>
          <button
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              background: "#1e1e2d",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 999,
              color: "rgba(255,255,255,0.7)",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            ← 返回
          </button>
        </Link>
        <button
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 14px",
            background: "#1e1e2d",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 999,
            color: "rgba(255,255,255,0.7)",
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          ≡ 队列任务
        </button>
      </div>

      {/* Hero */}
      <div
        style={{
          textAlign: "center",
          padding: "48px 32px 32px",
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
        <h1 style={{ fontSize: 40, fontWeight: "900", color: "#fff", marginBottom: 10 }}>邀请有礼</h1>
        <p style={{ fontSize: 15, color: "rgba(255,255,255,0.55)" }}>邀请好友，一起分享更多算力</p>

        {/* Rules Banner */}
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 16, padding: "8px 16px", background: "rgba(255,255,255,0.05)", borderRadius: 999, border: "1px solid rgba(255,255,255,0.08)" }}>
          <button style={{ background: "#1e1e2d", border: "none", color: "#fff", fontSize: 12, cursor: "pointer", padding: "2px 8px", borderRadius: 999 }}>
            活动规则
          </button>
          <span style={{ fontSize: 12, color: "#FFB347" }}>仅套餐用户享有邀请推荐权益</span>
        </div>
      </div>

      {/* Reward Cards */}
      <div style={{ display: "flex", gap: 16, padding: "0 32px 32px", justifyContent: "center" }}>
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
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 8 }}>邀请的好友成为个人版会员</p>
          <p style={{ fontSize: 22, fontWeight: "700", color: "#fff" }}>
            可获套餐 <span style={{ color: "#9B6BFF" }}>15%</span> 算力赠送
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
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 8 }}>好友获得套餐</p>
          <p style={{ fontSize: 22, fontWeight: "700", color: "#fff" }}>
            <span style={{ color: "#5FDFDF" }}>10%</span> 额外算力
          </p>
        </div>
      </div>

      {/* Invite Links */}
      <div style={{ display: "flex", gap: 16, padding: "0 32px 32px", justifyContent: "center", alignItems: "flex-start" }}>
        {/* My Invite Link */}
        <div
          style={{
            flex: 1,
            maxWidth: 580,
            background: "#1a1a2e",
            borderRadius: 16,
            padding: 24,
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: "600", color: "#fff", marginBottom: 16 }}>我的邀请链接</h3>

          <div style={{ marginBottom: 12 }}>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>邀请链接</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                readOnly
                value={INVITE_URL}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  background: "#0d0d1a",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 8,
                  color: "rgba(255,255,255,0.6)",
                  fontSize: 12,
                  outline: "none",
                }}
              />
              <button
                onClick={() => handleCopy("link")}
                style={{
                  padding: "8px 16px",
                  borderRadius: 999,
                  background: copied === "link" ? "#6B4EFF" : "#2a2a3e",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#fff",
                  fontSize: 12,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "background 0.2s",
                }}
              >
                {copied === "link" ? "已复制 ✓" : "复制链接"}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>邀请码</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                readOnly
                value="SZYQAI8"
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  background: "#0d0d1a",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 8,
                  color: "rgba(255,255,255,0.6)",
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
                  borderRadius: 999,
                  background: copied === "code" ? "#6B4EFF" : "#2a2a3e",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#fff",
                  fontSize: 12,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "background 0.2s",
                }}
              >
                {copied === "code" ? "已复制 ✓" : "复制邀请码"}
              </button>
            </div>
          </div>

          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", lineHeight: 1.6 }}>
            分享链接给好友，好友注册后你们都能获得奖励
          </p>
        </div>

        {/* QR Code */}
        <div
          style={{
            width: 240,
            flexShrink: 0,
            background: "#1a1a2e",
            borderRadius: 16,
            padding: 24,
            border: "1px solid rgba(255,255,255,0.06)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: "600", color: "#fff" }}>专属邀请二维码</h3>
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
              alt="邀请二维码"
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
              borderRadius: 999,
              background: "#2a2a3e",
              border: "1px solid rgba(255,255,255,0.1)",
              color: "#fff",
              fontSize: 13,
              cursor: "pointer",
              fontWeight: "500",
            }}
          >
            下载二维码
          </button>
        </div>
      </div>

      {/* Progress Section */}
      <div style={{ padding: "0 32px 32px" }}>
        <div
          style={{
            background: "#1a1a2e",
            borderRadius: 16,
            padding: "24px 32px",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
            <span>⏳</span>
            <span style={{ fontSize: 15, fontWeight: "600", color: "#fff" }}>我的邀请进度</span>
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 80 }}>
            {[{ num: "0", label: "已获算力" }, { num: "0", label: "邀请好友数量" }].map((stat) => (
              <div key={stat.label} style={{ textAlign: "center" }}>
                <p style={{ fontSize: 48, fontWeight: "900", color: "#fff", lineHeight: 1, marginBottom: 6 }}>{stat.num}</p>
                <p style={{ fontSize: 13, color: "rgba(255,255,255,0.45)" }}>{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Steps Section */}
      <div style={{ padding: "0 32px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 0,
            justifyContent: "center",
          }}
        >
          {[
            { step: "Step.1", title: "邀请好友", icon: "❤", desc: "分享邀请链接给好友" },
            { step: "Step.2", title: "好友首次注册并付费", icon: "😊", desc: "好友完成注册并升为个人版会员" },
            { step: "Step.3", title: "双方获得奖励", icon: "🎁", desc: "你和好友都获得算力奖励" },
          ].map((s, i) => (
            <div key={s.step} style={{ display: "flex", alignItems: "center" }}>
              <div
                style={{
                  width: 220,
                  background: "#1a1a2e",
                  borderRadius: 12,
                  padding: "20px 16px",
                  border: "1px solid rgba(255,255,255,0.06)",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 11, color: "#6B4EFF", fontWeight: "700" }}>{s.step}</span>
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
                <p style={{ fontSize: 13, fontWeight: "700", color: "#fff" }}>{s.title}</p>
                <p style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", lineHeight: 1.5 }}>{s.desc}</p>
              </div>
              {i < 2 && (
                <span style={{ margin: "0 8px", color: "rgba(255,255,255,0.2)", fontSize: 18 }}>→</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
