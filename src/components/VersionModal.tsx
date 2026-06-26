"use client";

import { useI18n, useTheme } from "@/components/uiPrefs";

interface VersionModalProps {
  onClose: () => void;
}

// 当前版本号 —— localStorage 用它做「已看过的版本」key。改版本号(连同下面的更新内容)
// 即可让弹窗对所有用户重新弹一次;同一版本内只弹一次。
export const VERSION = "2.2.4";

const updates: Array<[string, string]> = [
  ["字幕擦除：画布工具新增字幕擦除", "Subtitle removal: new subtitle eraser in the canvas tool"],
  ["算力优化：视频生成算力消耗下调", "Compute savings: lower compute cost for video generation"],
  ["超清分辨率：视频生成和爆款视频复刻新增 1080P/2K/4K", "Ultra-HD: 1080P/2K/4K added to video generation and viral video remake"],
  ["图片类型：新增产品主图，适配全电商作图场景", "Image types: new product hero image covering every e-commerce scenario"],
  ["自定义色值：部分 AI 工具支持色值自定义，精准调色", "Custom colors: select AI tools support custom color values for precise tuning"],
  ["账号功能：新增手机号换绑功能", "Account: phone number rebinding added"],
  ["线上开票：可以进行线上自行开票", "Online invoicing: issue invoices yourself online"],
  ["会员特权：开通会员快速生图、生视频，创作更高效", "Member perks: faster image and video generation for members"],
];

export default function VersionModal({ onClose }: VersionModalProps) {
  const { t } = useI18n();
  const { tokens } = useTheme();

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: tokens.overlay,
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
          background: tokens.card,
          borderRadius: 16,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          display: "flex",
          overflow: "hidden",
          maxHeight: "82dvh",
        }}
      >
        {/* Left Column */}
        <div style={{ flex: 1, padding: "24px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: "700", color: tokens.text, lineHeight: 1.5, marginBottom: 6 }}>
              {t("V2.2.4 版本重磅更新｜超多新功能上线 创作体验全面升级", "V2.2.4 Major Update | Tons of New Features, a Fully Upgraded Creative Experience")}
            </h2>
            <span style={{ fontSize: 12, color: tokens.textAlpha(0.35) }}>{t("4天前", "4 days ago")}</span>
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
              <span>✨</span>
              <span style={{ fontSize: 14, fontWeight: "600", color: tokens.text }}>{t("新增功能", "What's New")}</span>
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {updates.map(([zh, en], i) => (
                <li key={i} style={{ display: "flex", gap: 8, fontSize: 13, color: tokens.textAlpha(0.75), lineHeight: 1.5 }}>
                  <span style={{ color: tokens.accent, flexShrink: 0, marginTop: 2 }}>•</span>
                  <span>{t(zh, en)}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            onClick={onClose}
            style={{
              padding: "10px 0",
              borderRadius: 999,
              background: tokens.textAlpha(0.9),
              color: tokens.card,
              border: "none",
              cursor: "pointer",
              fontWeight: "600",
              fontSize: 14,
              marginTop: "auto",
            }}
          >
            {t("我知道了", "Got it")}
          </button>
        </div>

        {/* Right Column */}
        <div
          className="version-modal-right"
          style={{
            width: 220,
            background: "var(--et-surface-2)",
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
              background: "var(--et-surface-3)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              border: "1px solid rgba(var(--et-accent-rgb),0.3)",
            }}
          >
            <div
              style={{
                filter: "drop-shadow(0 0 16px rgba(var(--et-accent-rgb),0.4))",
                animation: "brandFadeUp 0.5s ease-out both",
              }}
            >
              {/* Card surface is a hardcoded dark gradient, so the dark
                  lockup (white wordmark) is used unconditionally — the light
                  variant's near-black text would vanish here. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/brand/engintel-logo-dark.png"
                alt="Engintel"
                draggable={false}
                style={{ width: 150, height: "auto", display: "block" }}
              />
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 11, color: "var(--et-text-subtle)" }}>{t("V2.2.4 新版本", "V2.2.4 New Release")}</div>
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
                    background: i % 2 === 0 ? "var(--et-surface)" : "var(--et-surface-2)",
                    border: "1px solid var(--et-border)",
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
