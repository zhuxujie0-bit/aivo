"use client";
import { useState } from "react";
import Link from "next/link";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

const PLANS = [
  {
    id: "basic",
    name: "基础版",
    nameEn: "Basic",
    badge: "7.9折",
    badgeEn: "21% Off",
    price: 1980,
    originalPrice: 2500,
    accentColor: "#9B6BFF",
    popular: false,
    features: [
      ["获得 25,000 算力", "25,000 compute credits"],
      ["可生成约 2,500 张图片", "Generate ~2,500 images"],
      ["团队 5 个席位", "5 team seats"],
      ["5 个品牌模型", "5 brand models"],
      ["同时进行 3 个任务", "3 concurrent tasks"],
      ["GPT Image 2 图片生成", "GPT Image 2 image generation"],
      ["套餐到期算力封存，续费继续使用", "Unused credits frozen at expiry, restored on renewal"],
    ],
  },
  {
    id: "pro",
    name: "专业版",
    nameEn: "Pro",
    badge: "最受欢迎",
    badgeEn: "Most Popular",
    price: 4980,
    originalPrice: 6550,
    accentColor: "#6B4EFF",
    popular: true,
    features: [
      ["获得 65,500 算力", "65,500 compute credits"],
      ["可生成约 6,550 张图片", "Generate ~6,550 images"],
      ["团队 20 个席位", "20 team seats"],
      ["15 个品牌模型", "15 brand models"],
      ["同时进行 8 个任务", "8 concurrent tasks"],
      ["GPT Image 2 + Veo3 视频生成", "GPT Image 2 + Veo3 video generation"],
      ["套餐到期算力封存，续费继续使用", "Unused credits frozen at expiry, restored on renewal"],
    ],
  },
  {
    id: "enterprise",
    name: "旗舰版",
    nameEn: "Ultimate",
    badge: "6.9折",
    badgeEn: "31% Off",
    price: 9980,
    originalPrice: 14460,
    accentColor: "#FF6EC7",
    popular: false,
    features: [
      ["获得 144,600 算力", "144,600 compute credits"],
      ["可生成约 14,460 张图片", "Generate ~14,460 images"],
      ["团队 50 个席位", "50 team seats"],
      ["30 个品牌模型", "30 brand models"],
      ["同时进行 20 个任务", "20 concurrent tasks"],
      ["全模型支持 + 优先队列", "All models + priority queue"],
      ["套餐到期算力封存，续费继续使用", "Unused credits frozen at expiry, restored on renewal"],
    ],
  },
];

function PaymentModal({ plan, onClose }: { plan: typeof PLANS[0]; onClose: () => void }) {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: tokens.overlay,
        backdropFilter: "blur(8px)",
        zIndex: 999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        boxSizing: "border-box",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: tokens.sidebar,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          borderRadius: 20,
          padding: isMobile ? "40px 24px" : "48px 40px",
          width: 440,
          maxWidth: "100%",
          boxSizing: "border-box",
          position: "relative",
          color: tokens.text,
          textAlign: "center",
        }}
      >
        <button
          onClick={onClose}
          style={{ position: "absolute", top: 16, right: 20, background: "none", border: "none", color: tokens.textAlpha(0.4), cursor: "pointer", fontSize: 22 }}
        >
          ×
        </button>

        <div style={{ fontSize: 48, marginBottom: 20 }}>🚧</div>
        <h3 style={{ fontSize: 22, fontWeight: 700, marginBottom: 10 }}>{t("支付功能即将上线", "Payments Coming Soon")}</h3>
        <p style={{ color: tokens.textAlpha(0.45), fontSize: 14, lineHeight: 1.7, marginBottom: 28 }}>
          {t(plan.name, plan.nameEn)}（¥{plan.price.toLocaleString()}{t("/年", "/yr")}）{t("正在接入支付渠道，", "is being connected to payment channels.")}<br />
          {t("请联系客服完成购买。", "Please contact support to complete your purchase.")}
        </p>

        <div
          style={{
            background: "rgba(107,78,255,0.1)",
            border: "1px solid rgba(107,78,255,0.25)",
            borderRadius: 12,
            padding: "16px 20px",
            marginBottom: 24,
            textAlign: "left",
          }}
        >
          <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), marginBottom: 6 }}>{t("联系方式", "Contact")}</p>
          <p style={{ fontSize: 14, color: tokens.text, marginBottom: 4 }}>{t("微信：szyqai_support", "WeChat: szyqai_support")}</p>
          <p style={{ fontSize: 14, color: tokens.text }}>{t("邮件：support@szyqai.com", "Email: support@szyqai.com")}</p>
        </div>

        <button
          onClick={onClose}
          style={{
            width: "100%",
            padding: "13px",
            borderRadius: 12,
            border: "none",
            background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
            color: "#fff",
            fontSize: 15,
            fontWeight: 700,
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
          }}
        >
          {t("我知道了", "Got it")}
        </button>
      </div>
    </div>
  );
}

export default function PricingInner() {
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();

  return (
    <div style={{ padding: isMobile ? "28px 16px" : "40px 32px", fontFamily: "'Noto Sans SC', sans-serif", color: tokens.text, minHeight: "100vh" }}>
      <div style={{ maxWidth: 1000, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: isMobile ? 32 : 48 }}>
          <Link href="/agent/inspiration" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: tokens.textAlpha(0.4), textDecoration: "none", marginBottom: 20 }}>
            {t("← 返回平台", "← Back to Platform")}
          </Link>
          <h1 style={{ fontSize: isMobile ? 26 : 32, fontWeight: 900, margin: "0 0 8px" }}>{t("版本定价", "Plans & Pricing")}</h1>
          <p style={{ fontSize: 14, color: tokens.textAlpha(0.45), margin: 0 }}>
            {t("灵活的VIP会员套餐，满足个人与团队需求", "Flexible VIP plans for individuals and teams")}
          </p>
        </div>

        {/* Plans grid */}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: isMobile ? 14 : 20 }}>
          {PLANS.map(plan => (
            <div
              key={plan.id}
              style={{
                background: plan.popular
                  ? "linear-gradient(135deg, rgba(107,78,255,0.12), rgba(107,78,255,0.04))"
                  : tokens.textAlpha(0.02),
                border: `1px solid ${plan.popular ? "rgba(107,78,255,0.45)" : tokens.borderAlpha(0.08)}`,
                borderRadius: 18,
                padding: isMobile ? "26px 22px" : "28px 24px",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  background: plan.popular ? tokens.accent : tokens.textAlpha(0.07),
                  color: plan.popular ? "#fff" : tokens.textAlpha(0.55),
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 6,
                  padding: "3px 10px",
                  marginBottom: 16,
                  alignSelf: "flex-start",
                }}
              >
                {t(plan.badge, plan.badgeEn)}
              </span>

              <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 12px" }}>{t(plan.name, plan.nameEn)}</h3>

              <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginBottom: 4 }}>
                <span style={{ fontSize: 13, color: tokens.textAlpha(0.5) }}>¥</span>
                <span style={{ fontSize: 40, fontWeight: 900, lineHeight: 1 }}>{plan.price.toLocaleString()}</span>
                <span style={{ fontSize: 13, color: tokens.textAlpha(0.4) }}>{t("/年", "/yr")}</span>
              </div>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.3), textDecoration: "line-through", margin: "0 0 16px" }}>
                ¥{plan.originalPrice.toLocaleString()} {t("/年", "/yr")}
              </p>

              <div style={{ height: 1, background: tokens.borderAlpha(0.06), margin: "0 0 16px" }} />

              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 24px", display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                {plan.features.map((f, i) => (
                  <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 13, color: tokens.textAlpha(0.65) }}>
                    <span style={{ color: plan.accentColor, flexShrink: 0 }}>✓</span>
                    {t(f[0], f[1])}
                  </li>
                ))}
              </ul>

              <button
                onClick={() => setSelectedPlan(plan.id)}
                style={{
                  width: "100%",
                  padding: "13px",
                  borderRadius: 10,
                  boxSizing: "border-box",
                  border: plan.popular ? "none" : "1px solid rgba(107,78,255,0.35)",
                  background: plan.popular ? "linear-gradient(135deg, #6B4EFF, #9B6BFF)" : "transparent",
                  color: plan.popular ? "#fff" : tokens.text,
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                {t("订阅", "Subscribe to")} {t(plan.name, plan.nameEn)}
              </button>
            </div>
          ))}
        </div>

        <p style={{ textAlign: "center", fontSize: 13, color: tokens.textAlpha(0.3), marginTop: 28 }}>
          {t("需要定制企业方案？", "Need a custom enterprise plan?")}
          <a href="mailto:support@szyqai.com" style={{ color: tokens.accent, marginLeft: 4, textDecoration: "none" }}>{t("联系我们", "Contact us")}</a>
        </p>
      </div>

      {selectedPlan && (
        <PaymentModal
          plan={PLANS.find(p => p.id === selectedPlan)!}
          onClose={() => setSelectedPlan(null)}
        />
      )}
    </div>
  );
}
