"use client";

import { LogoMark } from "@/components/Logo";

interface VersionModalProps {
  onClose: () => void;
}

const updates = [
  "字幕擦除：画布工具新增字幕擦除",
  "算力优化：视频生成算力消耗下调",
  "超清分辨率：视频生成和爆款视频复刻新增 1080P/2K/4K",
  "图片类型：新增产品主图，适配全电商作图场景",
  "自定义色值：部分 AI 工具支持色值自定义，精准调色",
  "账号功能：新增手机号换绑功能",
  "线上开票：可以进行线上自行开票",
  "会员特权：开通会员快速生图、生视频，创作更高效",
];

export default function VersionModal({ onClose }: VersionModalProps) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.7)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 500,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          width: "min(560px, 92vw)",
          background: "#1a1a2e",
          borderRadius: 16,
          border: "1px solid rgba(255,255,255,0.1)",
          display: "flex",
          overflow: "hidden",
          maxHeight: "82dvh",
        }}
      >
        {/* Left Column */}
        <div style={{ flex: 1, padding: "24px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: "700", color: "#fff", lineHeight: 1.5, marginBottom: 6 }}>
              V2.2.4 版本重磅更新｜超多新功能上线 创作体验全面升级
            </h2>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>4天前</span>
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
              <span>✨</span>
              <span style={{ fontSize: 14, fontWeight: "600", color: "#fff" }}>新增功能</span>
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {updates.map((item, i) => (
                <li key={i} style={{ display: "flex", gap: 8, fontSize: 13, color: "rgba(255,255,255,0.75)", lineHeight: 1.5 }}>
                  <span style={{ color: "#6B4EFF", flexShrink: 0, marginTop: 2 }}>•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            onClick={onClose}
            style={{
              padding: "10px 0",
              borderRadius: 999,
              background: "rgba(255,255,255,0.9)",
              color: "#111",
              border: "none",
              cursor: "pointer",
              fontWeight: "600",
              fontSize: 14,
              marginTop: "auto",
            }}
          >
            我知道了
          </button>
        </div>

        {/* Right Column */}
        <div
          className="version-modal-right"
          style={{
            width: 220,
            background: "linear-gradient(160deg, #1a0a50, #0d1a3a)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            gap: 16,
          }}
        >
          <div
            style={{
              width: 180,
              height: 260,
              borderRadius: 12,
              background: "linear-gradient(135deg, #2d1a7a, #1a3a6a)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              border: "1px solid rgba(107,78,255,0.3)",
            }}
          >
            <div style={{ filter: "drop-shadow(0 0 16px rgba(107,78,255,0.4))" }}>
              <LogoMark size={56} />
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#fff", letterSpacing: 2, fontFamily: "'Inter','Noto Sans SC',system-ui,sans-serif" }}>ENGINTEL</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>V2.2.4 新版本</div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 4,
                width: "80%",
              }}
            >
              {[...Array(6)].map((_, i) => (
                <div
                  key={i}
                  style={{
                    height: 28,
                    borderRadius: 4,
                    background: `linear-gradient(135deg, hsl(${240 + i * 20}, 60%, 40%), hsl(${260 + i * 20}, 60%, 30%))`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
