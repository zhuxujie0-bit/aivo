"use client";
import { useState } from "react";
import Link from "next/link";

const PLANS = [
  {
    id: "basic",
    name: "基础版",
    badge: "7.9折",
    price: 1980,
    originalPrice: 2500,
    accentColor: "#9B6BFF",
    popular: false,
    features: [
      "获得 25,000 算力",
      "可生成约 2,500 张图片",
      "团队 5 个席位",
      "5 个品牌模型",
      "同时进行 3 个任务",
      "GPT Image 2 图片生成",
      "套餐到期算力封存，续费继续使用",
    ],
  },
  {
    id: "pro",
    name: "专业版",
    badge: "最受欢迎",
    price: 4980,
    originalPrice: 6550,
    accentColor: "#6B4EFF",
    popular: true,
    features: [
      "获得 65,500 算力",
      "可生成约 6,550 张图片",
      "团队 20 个席位",
      "15 个品牌模型",
      "同时进行 8 个任务",
      "GPT Image 2 + Veo3 视频生成",
      "套餐到期算力封存，续费继续使用",
    ],
  },
  {
    id: "enterprise",
    name: "旗舰版",
    badge: "6.9折",
    price: 9980,
    originalPrice: 14460,
    accentColor: "#FF6EC7",
    popular: false,
    features: [
      "获得 144,600 算力",
      "可生成约 14,460 张图片",
      "团队 50 个席位",
      "30 个品牌模型",
      "同时进行 20 个任务",
      "全模型支持 + 优先队列",
      "套餐到期算力封存，续费继续使用",
    ],
  },
];

function PaymentModal({ plan, onClose }: { plan: typeof PLANS[0]; onClose: () => void }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.75)",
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
          width: 440,
          position: "relative",
          color: "#fff",
          textAlign: "center",
        }}
      >
        <button
          onClick={onClose}
          style={{ position: "absolute", top: 16, right: 20, background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 22 }}
        >
          ×
        </button>

        <div style={{ fontSize: 48, marginBottom: 20 }}>🚧</div>
        <h3 style={{ fontSize: 22, fontWeight: 700, marginBottom: 10 }}>支付功能即将上线</h3>
        <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 14, lineHeight: 1.7, marginBottom: 28 }}>
          {plan.name}（¥{plan.price.toLocaleString()}/年）正在接入支付渠道，<br />
          请联系客服完成购买。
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
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>联系方式</p>
          <p style={{ fontSize: 14, color: "#fff", marginBottom: 4 }}>微信：szyqai_support</p>
          <p style={{ fontSize: 14, color: "#fff" }}>邮件：support@szyqai.com</p>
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
          我知道了
        </button>
      </div>
    </div>
  );
}

export default function PricingInner() {
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

  return (
    <div style={{ padding: "40px 32px", fontFamily: "'Noto Sans SC', sans-serif", color: "#fff", minHeight: "100vh" }}>
      <div style={{ maxWidth: 1000, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: 48 }}>
          <Link href="/agent/inspiration" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "rgba(255,255,255,0.4)", textDecoration: "none", marginBottom: 20 }}>
            ← 返回平台
          </Link>
          <h1 style={{ fontSize: 32, fontWeight: 900, margin: "0 0 8px" }}>版本定价</h1>
          <p style={{ fontSize: 14, color: "rgba(255,255,255,0.45)", margin: 0 }}>
            灵活的VIP会员套餐，满足个人与团队需求
          </p>
        </div>

        {/* Plans grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
          {PLANS.map(plan => (
            <div
              key={plan.id}
              style={{
                background: plan.popular
                  ? "linear-gradient(135deg, rgba(107,78,255,0.12), rgba(107,78,255,0.04))"
                  : "rgba(255,255,255,0.02)",
                border: `1px solid ${plan.popular ? "rgba(107,78,255,0.45)" : "rgba(255,255,255,0.08)"}`,
                borderRadius: 18,
                padding: "28px 24px",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  background: plan.popular ? "#6B4EFF" : "rgba(255,255,255,0.07)",
                  color: plan.popular ? "#fff" : "rgba(255,255,255,0.55)",
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 6,
                  padding: "3px 10px",
                  marginBottom: 16,
                  alignSelf: "flex-start",
                }}
              >
                {plan.badge}
              </span>

              <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 12px" }}>{plan.name}</h3>

              <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginBottom: 4 }}>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>¥</span>
                <span style={{ fontSize: 40, fontWeight: 900, lineHeight: 1 }}>{plan.price.toLocaleString()}</span>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>/年</span>
              </div>
              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.3)", textDecoration: "line-through", margin: "0 0 16px" }}>
                ¥{plan.originalPrice.toLocaleString()} /年
              </p>

              <div style={{ height: 1, background: "rgba(255,255,255,0.06)", margin: "0 0 16px" }} />

              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 24px", display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                {plan.features.map((f, i) => (
                  <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 13, color: "rgba(255,255,255,0.65)" }}>
                    <span style={{ color: plan.accentColor, flexShrink: 0 }}>✓</span>
                    {f}
                  </li>
                ))}
              </ul>

              <button
                onClick={() => setSelectedPlan(plan.id)}
                style={{
                  width: "100%",
                  padding: "13px",
                  borderRadius: 10,
                  border: plan.popular ? "none" : "1px solid rgba(107,78,255,0.35)",
                  background: plan.popular ? "linear-gradient(135deg, #6B4EFF, #9B6BFF)" : "transparent",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                订阅 {plan.name}
              </button>
            </div>
          ))}
        </div>

        <p style={{ textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.3)", marginTop: 28 }}>
          需要定制企业方案？
          <a href="mailto:support@szyqai.com" style={{ color: "#6B4EFF", marginLeft: 4, textDecoration: "none" }}>联系我们</a>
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
