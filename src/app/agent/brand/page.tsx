"use client";

import { useState } from "react";

function ComingSoonModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(8px)",
        zIndex: 999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: "#111118",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 20,
          padding: "48px 40px",
          width: 400,
          textAlign: "center",
          color: "#fff",
          position: "relative",
        }}
      >
        <button
          onClick={onClose}
          style={{ position: "absolute", top: 16, right: 20, background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 22 }}
        >
          ×
        </button>
        <div style={{ fontSize: 48, marginBottom: 16 }}>🔧</div>
        <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10 }}>功能开发中</h3>
        <p style={{ fontSize: 14, color: "rgba(255,255,255,0.45)", lineHeight: 1.7, marginBottom: 28 }}>
          品牌功能正在紧张开发中，敬请期待。
        </p>
        <button
          onClick={onClose}
          style={{
            padding: "11px 32px",
            borderRadius: 999,
            border: "none",
            background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          好的，期待
        </button>
      </div>
    </div>
  );
}

export default function BrandPage() {
  const [showComingSoon, setShowComingSoon] = useState(false);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0d0d1a",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
      }}
    >
      <h1 style={{ fontSize: 24, fontWeight: "700", color: "#fff", marginBottom: 8, textAlign: "center" }}>品牌中心</h1>
      <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 48, textAlign: "center" }}>
        定制您的专属品牌形象与模版
      </p>

      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", justifyContent: "center" }}>
        {/* Card 1: Brand Model */}
        <div
          style={{
            width: 360,
            height: 380,
            borderRadius: 20,
            background: "linear-gradient(160deg, #1a0a50 0%, #0d1a4a 100%)",
            border: "1px solid rgba(107,78,255,0.2)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            position: "relative",
            overflow: "hidden",
            transition: "transform 0.2s, box-shadow 0.2s",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLDivElement).style.transform = "translateY(-4px)";
            (e.currentTarget as HTMLDivElement).style.boxShadow = "0 16px 40px rgba(107,78,255,0.3)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLDivElement).style.transform = "translateY(0)";
            (e.currentTarget as HTMLDivElement).style.boxShadow = "none";
          }}
        >
          {/* Background decoration */}
          <div style={{ position: "absolute", top: -40, right: -40, width: 160, height: 160, borderRadius: "50%", background: "rgba(107,78,255,0.1)" }} />
          <div style={{ position: "absolute", bottom: -30, left: -30, width: 120, height: 120, borderRadius: "50%", background: "rgba(155,107,255,0.08)" }} />

          {/* Sparkle particles */}
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                width: 4,
                height: 4,
                borderRadius: "50%",
                background: "#9B6BFF",
                opacity: 0.6,
                top: `${20 + i * 12}%`,
                left: `${10 + i * 14}%`,
              }}
            />
          ))}

          {/* Mascot */}
          <div
            style={{
              width: 100,
              height: 100,
              background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 24,
              boxShadow: "0 0 30px rgba(107,78,255,0.5)",
              fontSize: 50,
            }}
          >
            🐘
          </div>

          <h2 style={{ fontSize: 22, fontWeight: "700", color: "#fff", marginBottom: 12, textAlign: "center" }}>品牌模型</h2>
          <p
            style={{
              fontSize: 13,
              color: "rgba(255,255,255,0.55)",
              textAlign: "center",
              lineHeight: 1.7,
              maxWidth: 260,
              padding: "0 16px",
            }}
          >
            定制属于您的专属个性化模型，定义品牌的语言、视觉与风格。
          </p>

          <button
            onClick={() => setShowComingSoon(true)}
            style={{
              marginTop: 28,
              padding: "10px 28px",
              borderRadius: 999,
              background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
              border: "none",
              color: "#fff",
              fontSize: 14,
              fontWeight: "600",
              cursor: "pointer",
            }}
          >
            立即创建
          </button>
        </div>

        {/* Card 2: Brand Templates */}
        <div
          style={{
            width: 360,
            height: 380,
            borderRadius: 20,
            background: "linear-gradient(160deg, #0a2a3a 0%, #0a1a4a 100%)",
            border: "1px solid rgba(95,223,223,0.15)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            position: "relative",
            overflow: "hidden",
            transition: "transform 0.2s, box-shadow 0.2s",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLDivElement).style.transform = "translateY(-4px)";
            (e.currentTarget as HTMLDivElement).style.boxShadow = "0 16px 40px rgba(95,223,223,0.2)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLDivElement).style.transform = "translateY(0)";
            (e.currentTarget as HTMLDivElement).style.boxShadow = "none";
          }}
        >
          {/* Background decoration */}
          <div style={{ position: "absolute", top: -50, left: -50, width: 180, height: 180, borderRadius: "50%", background: "rgba(95,223,223,0.07)" }} />
          <div style={{ position: "absolute", bottom: -20, right: -20, width: 100, height: 100, borderRadius: "50%", background: "rgba(59,130,246,0.08)" }} />

          {/* Floating card illustration */}
          <div style={{ position: "relative", marginBottom: 24 }}>
            <div
              style={{
                width: 100,
                height: 100,
                background: "linear-gradient(135deg, #5FDFDF, #3B82F6)",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 0 30px rgba(95,223,223,0.4)",
                fontSize: 50,
              }}
            >
              🐘
            </div>
            {/* Floating card elements */}
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                style={{
                  position: "absolute",
                  width: 48,
                  height: 32,
                  borderRadius: 6,
                  background: `linear-gradient(135deg, hsl(${180 + i * 30}, 60%, 30%), hsl(${210 + i * 30}, 60%, 20%))`,
                  border: "1px solid rgba(255,255,255,0.1)",
                  top: `${i * 20}%`,
                  right: i % 2 === 0 ? -50 : -40,
                  transform: `rotate(${-10 + i * 5}deg)`,
                }}
              />
            ))}
          </div>

          <h2 style={{ fontSize: 22, fontWeight: "700", color: "#fff", marginBottom: 12, textAlign: "center" }}>品牌模版</h2>
          <p
            style={{
              fontSize: 13,
              color: "rgba(255,255,255,0.55)",
              textAlign: "center",
              lineHeight: 1.7,
              maxWidth: 260,
              padding: "0 16px",
            }}
          >
            使用预设的专业模版，快速生成高质量的营销物料
          </p>

          <button
            onClick={() => setShowComingSoon(true)}
            style={{
              marginTop: 28,
              padding: "10px 28px",
              borderRadius: 999,
              background: "linear-gradient(135deg, #5FDFDF, #3B82F6)",
              border: "none",
              color: "#fff",
              fontSize: 14,
              fontWeight: "600",
              cursor: "pointer",
            }}
          >
            浏览模版
          </button>
        </div>
      </div>

      {showComingSoon && <ComingSoonModal onClose={() => setShowComingSoon(false)} />}
    </div>
  );
}
