"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

// ─── Pricing tiers ────────────────────────────────────────────────────────────
const PLANS = [
  {
    id: "basic",
    name: "基础版",
    badge: "7.9折",
    price: 1980,
    originalPrice: 2500,
    credits: 25000,
    images: 2500,
    seats: 5,
    brandModels: 5,
    concurrent: 3,
    color: "linear-gradient(135deg, #1a1a3a, #2a1a5a)",
    accentColor: "#9B6BFF",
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
    credits: 65500,
    images: 6550,
    seats: 20,
    brandModels: 15,
    concurrent: 8,
    color: "linear-gradient(135deg, #2a0a4a, #5a1a9a)",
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
    credits: 144600,
    images: 14460,
    seats: 50,
    brandModels: 30,
    concurrent: 20,
    color: "linear-gradient(135deg, #1a0a2a, #4a1a5a)",
    accentColor: "#FF6EC7",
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

// ─── AI Tools showcase ─────────────────────────────────────────────────────────
const TOOLS = [
  { label: "AI抠图", desc: "自动识别前景，精准智能抠图，一键去除背景", tag: "热门" },
  { label: "无损放大", desc: "4× 无损放大，保持原图清晰度，适配各平台尺寸规范", tag: null },
  { label: "AI超清", desc: "智能提升画质，让模糊变清晰，还原产品细节", tag: null },
  { label: "场景替换", desc: "AI智能替换产品背景，一键生成多场景主图", tag: "New" },
  { label: "商品换色", desc: "智能改变产品颜色，保持材质光泽，无需重拍", tag: null },
];

// ─── Platform logos ────────────────────────────────────────────────────────────
const PLATFORMS = ["Amazon", "Temu", "Shopee", "TikTok Shop", "Lazada", "速卖通"];

// ─── Feature highlights ────────────────────────────────────────────────────────
const FEATURES = [
  {
    icon: (
      <svg width="28" height="28" fill="none" stroke="#6B4EFF" strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
      </svg>
    ),
    title: "一键生成主图",
    desc: "输入商品卖点，AI 秒出多平台规格主图，告别外包设计师",
  },
  {
    icon: (
      <svg width="28" height="28" fill="none" stroke="#FF6EC7" strokeWidth="1.8" viewBox="0 0 24 24">
        <polygon points="23 7 16 12 23 17 23 7" />
        <rect x="1" y="5" width="15" height="14" rx="2" />
      </svg>
    ),
    title: "AI视频生成",
    desc: "产品图一键转短视频，Veo3 + SeedDance 双引擎，适配投流素材",
  },
  {
    icon: (
      <svg width="28" height="28" fill="none" stroke="#FFD700" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    ),
    title: "详情页自动生成",
    desc: "AI 规划详情图分区结构，8 节并行生成，国内外格式双模式",
  },
  {
    icon: (
      <svg width="28" height="28" fill="none" stroke="#00D4AA" strokeWidth="1.8" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
      </svg>
    ),
    title: "多平台适配",
    desc: "Amazon、Temu、Shopee、TikTok Shop 等 6 大平台视觉规则内置",
  },
];

function NavBar({ onPricingClick }: { onPricingClick: () => void }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handler);
    return () => window.removeEventListener("scroll", handler);
  }, []);

  return (
    <nav
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 40px",
        height: 64,
        background: scrolled ? "rgba(13,13,26,0.95)" : "transparent",
        backdropFilter: scrolled ? "blur(12px)" : "none",
        borderBottom: scrolled ? "1px solid rgba(255,255,255,0.06)" : "none",
        transition: "all 0.3s",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
    >
      {/* Logo */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: "linear-gradient(135deg, #1a0a40, #2d1a7a)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 16px rgba(107,78,255,0.4)",
          }}
        >
          <span style={{ fontSize: 18 }}>🐘</span>
        </div>
        <span style={{ fontSize: 17, fontWeight: 800, color: "#fff", letterSpacing: 0.5 }}>SZYQAI</span>
      </div>

      {/* Nav links */}
      <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
        {[
          { label: "首页", href: "#hero" },
          { label: "核心功能", href: "#features" },
          { label: "AI工具", href: "#tools" },
        ].map(item => (
          <a
            key={item.label}
            href={item.href}
            style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", textDecoration: "none", transition: "color 0.2s" }}
            onMouseEnter={e => (e.currentTarget.style.color = "#fff")}
            onMouseLeave={e => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")}
          >
            {item.label}
          </a>
        ))}
        <button
          onClick={onPricingClick}
          style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
          onMouseEnter={e => (e.currentTarget.style.color = "#fff")}
          onMouseLeave={e => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")}
        >
          版本定价
        </button>
      </div>

      {/* CTA buttons */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Link
          href="/login"
          style={{
            fontSize: 14,
            color: "rgba(255,255,255,0.7)",
            textDecoration: "none",
            padding: "8px 16px",
          }}
        >
          登录
        </Link>
        <Link
          href="/login"
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: "#fff",
            textDecoration: "none",
            padding: "9px 22px",
            background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
            borderRadius: 8,
            boxShadow: "0 4px 16px rgba(107,78,255,0.35)",
          }}
        >
          免费开始
        </Link>
      </div>
    </nav>
  );
}

function HeroSection() {
  const router = useRouter();
  const [input, setInput] = useState("");

  function handleGenerate() {
    if (input.trim()) {
      router.push(`/login?redirect=/agent/inspiration&q=${encodeURIComponent(input.trim())}`);
    } else {
      router.push("/login");
    }
  }

  return (
    <section
      id="hero"
      style={{
        position: "relative",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        padding: "0 24px",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
    >
      {/* Animated gradient background */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse 80% 60% at 50% 40%, rgba(107,78,255,0.18) 0%, transparent 70%), radial-gradient(ellipse 60% 40% at 80% 60%, rgba(255,110,199,0.1) 0%, transparent 60%), #0d0d1a",
        }}
      />
      {/* Grid lines */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "linear-gradient(rgba(107,78,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(107,78,255,0.04) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          maskImage: "radial-gradient(ellipse 90% 70% at 50% 50%, black 40%, transparent 100%)",
        }}
      />

      <div style={{ position: "relative", textAlign: "center", maxWidth: 820 }}>
        {/* Badge */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            background: "rgba(107,78,255,0.12)",
            border: "1px solid rgba(107,78,255,0.3)",
            borderRadius: 999,
            padding: "6px 16px",
            marginBottom: 32,
          }}
        >
          <span style={{ fontSize: 12, color: "#9B6BFF", fontWeight: 600 }}>✦ GPT Image 2 + Veo3</span>
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>最新模型已上线</span>
        </div>

        {/* Headline */}
        <h1
          style={{
            fontSize: "clamp(36px, 5.5vw, 68px)",
            fontWeight: 900,
            lineHeight: 1.1,
            color: "#fff",
            margin: "0 0 20px",
            letterSpacing: -1,
          }}
        >
          跨境电商内容创作
          <br />
          <span
            style={{
              background: "linear-gradient(135deg, #6B4EFF, #FF6EC7, #FFD700)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            一步到位
          </span>
        </h1>

        {/* Subheading */}
        <p
          style={{
            fontSize: 18,
            color: "rgba(255,255,255,0.55)",
            margin: "0 auto 48px",
            maxWidth: 560,
            lineHeight: 1.7,
          }}
        >
          一键生成亚马逊主图、详情页、爆款短视频
          <br />
          支持 Amazon · Temu · Shopee · TikTok Shop 等多平台
        </p>

        {/* Input + CTA */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 0,
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 14,
            padding: "6px 6px 6px 20px",
            maxWidth: 600,
            margin: "0 auto 24px",
            backdropFilter: "blur(8px)",
          }}
        >
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleGenerate()}
            placeholder="输入产品名称和卖点，例如：无线耳机，主动降噪，地铁通勤"
            style={{
              flex: 1,
              background: "none",
              border: "none",
              outline: "none",
              color: "#fff",
              fontSize: 14,
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
          />
          <button
            onClick={handleGenerate}
            style={{
              background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
              color: "#fff",
              border: "none",
              borderRadius: 10,
              padding: "12px 28px",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            生成创意 →
          </button>
        </div>

        {/* Platform tags */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>已支持平台：</span>
          {PLATFORMS.map(p => (
            <span
              key={p}
              style={{
                fontSize: 12,
                color: "rgba(255,255,255,0.5)",
                background: "rgba(255,255,255,0.06)",
                borderRadius: 6,
                padding: "3px 10px",
              }}
            >
              {p}
            </span>
          ))}
        </div>
      </div>

      {/* Scroll indicator */}
      <div
        style={{
          position: "absolute",
          bottom: 32,
          left: "50%",
          transform: "translateX(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
          color: "rgba(255,255,255,0.3)",
          fontSize: 11,
        }}
      >
        <span>向下滚动</span>
        <div style={{ width: 1, height: 40, background: "linear-gradient(to bottom, rgba(107,78,255,0.6), transparent)" }} />
      </div>
    </section>
  );
}

function FeaturesSection() {
  return (
    <section
      id="features"
      style={{
        padding: "100px 40px",
        maxWidth: 1200,
        margin: "0 auto",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
    >
      <div style={{ textAlign: "center", marginBottom: 64 }}>
        <p style={{ fontSize: 13, color: "#6B4EFF", fontWeight: 600, marginBottom: 12, letterSpacing: 2 }}>核心功能</p>
        <h2 style={{ fontSize: 42, fontWeight: 900, color: "#fff", margin: "0 0 16px" }}>
          专为跨境卖家打造
        </h2>
        <p style={{ fontSize: 16, color: "rgba(255,255,255,0.45)", maxWidth: 480, margin: "0 auto" }}>
          从产品描述到爆款内容，AI 一键完成，节省 90% 设计时间
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 20 }}>
        {FEATURES.map((feat, i) => (
          <div
            key={i}
            style={{
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.07)",
              borderRadius: 16,
              padding: "32px 28px",
              display: "flex",
              gap: 20,
              alignItems: "flex-start",
              transition: "border-color 0.2s",
            }}
            onMouseEnter={e => (e.currentTarget.style.borderColor = "rgba(107,78,255,0.3)")}
            onMouseLeave={e => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.07)")}
          >
            <div style={{ flexShrink: 0 }}>{feat.icon}</div>
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: "0 0 8px" }}>{feat.title}</h3>
              <p style={{ fontSize: 14, color: "rgba(255,255,255,0.5)", lineHeight: 1.6, margin: 0 }}>{feat.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ToolsSection() {
  const [active, setActive] = useState(0);

  return (
    <section
      id="tools"
      style={{
        padding: "80px 40px",
        background: "rgba(107,78,255,0.04)",
        borderTop: "1px solid rgba(255,255,255,0.05)",
        borderBottom: "1px solid rgba(255,255,255,0.05)",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
    >
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <p style={{ fontSize: 13, color: "#FF6EC7", fontWeight: 600, marginBottom: 12, letterSpacing: 2 }}>AI 工具</p>
          <h2 style={{ fontSize: 38, fontWeight: 900, color: "#fff", margin: "0 0 12px" }}>专业 AI 创作工具</h2>
          <p style={{ fontSize: 15, color: "rgba(255,255,255,0.45)" }}>
            适配 Amazon、Temu 等跨境电商平台
          </p>
        </div>

        {/* Tool tabs */}
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 40, flexWrap: "wrap" }}>
          {TOOLS.map((tool, i) => (
            <button
              key={i}
              onClick={() => setActive(i)}
              style={{
                background: active === i ? "rgba(107,78,255,0.2)" : "rgba(255,255,255,0.04)",
                border: `1px solid ${active === i ? "#6B4EFF" : "rgba(255,255,255,0.08)"}`,
                borderRadius: 999,
                padding: "9px 20px",
                color: active === i ? "#fff" : "rgba(255,255,255,0.6)",
                fontSize: 14,
                fontWeight: active === i ? 600 : 400,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontFamily: "'Noto Sans SC', sans-serif",
              }}
            >
              {tool.label}
              {tool.tag && (
                <span
                  style={{
                    fontSize: 10,
                    background: tool.tag === "热门" ? "#FF6EC7" : "#6B4EFF",
                    color: "#fff",
                    borderRadius: 4,
                    padding: "1px 6px",
                  }}
                >
                  {tool.tag}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Tool demo card */}
        <div
          style={{
            background: "linear-gradient(135deg, rgba(107,78,255,0.08), rgba(255,110,199,0.05))",
            border: "1px solid rgba(107,78,255,0.2)",
            borderRadius: 20,
            padding: "48px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 40,
            minHeight: 260,
          }}
        >
          <div style={{ flex: 1 }}>
            <h3 style={{ fontSize: 28, fontWeight: 900, color: "#fff", marginBottom: 12 }}>{TOOLS[active].label}</h3>
            <p style={{ fontSize: 16, color: "rgba(255,255,255,0.6)", lineHeight: 1.7, marginBottom: 28 }}>{TOOLS[active].desc}</p>
            <Link
              href="/login"
              style={{
                display: "inline-block",
                padding: "12px 28px",
                background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
                borderRadius: 10,
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              免费体验 →
            </Link>
          </div>

          {/* Placeholder visual */}
          <div
            style={{
              width: 280,
              height: 200,
              borderRadius: 14,
              background: `linear-gradient(135deg, ${["#1a0a2a","#0a2a1a","#0a1a2a","#2a1a0a","#2a0a2a"][active]}, ${["#3a1a5a","#1a5a3a","#1a3a5a","#5a3a1a","#5a1a5a"][active]})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              border: "1px solid rgba(255,255,255,0.08)",
              color: "rgba(255,255,255,0.2)",
              fontSize: 14,
              flexDirection: "column",
              gap: 8,
            }}
          >
            <svg width="40" height="40" fill="none" stroke="rgba(107,78,255,0.5)" strokeWidth="1.5" viewBox="0 0 24 24">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <span>{TOOLS[active].label} 演示</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function PricingSection({ innerRef }: { innerRef?: React.RefObject<HTMLElement | null> }) {
  return (
    <section
      ref={innerRef}
      id="pricing"
      style={{
        padding: "100px 40px",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
    >
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 64 }}>
          <p style={{ fontSize: 13, color: "#FFD700", fontWeight: 600, marginBottom: 12, letterSpacing: 2 }}>版本定价</p>
          <h2 style={{ fontSize: 40, fontWeight: 900, color: "#fff", margin: "0 0 12px" }}>灵活的VIP会员套餐</h2>
          <p style={{ fontSize: 15, color: "rgba(255,255,255,0.45)" }}>满足个人与团队需求，套餐到期算力封存，续费可继续使用</p>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
          {PLANS.map(plan => (
            <div
              key={plan.id}
              style={{
                background: plan.popular
                  ? "linear-gradient(135deg, rgba(107,78,255,0.15), rgba(107,78,255,0.05))"
                  : "rgba(255,255,255,0.02)",
                border: plan.popular ? "1px solid rgba(107,78,255,0.5)" : "1px solid rgba(255,255,255,0.08)",
                borderRadius: 20,
                padding: "32px 28px",
                position: "relative",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {/* Badge */}
              <div
                style={{
                  display: "inline-block",
                  background: plan.popular ? "#6B4EFF" : "rgba(255,255,255,0.08)",
                  color: plan.popular ? "#fff" : "rgba(255,255,255,0.6)",
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 6,
                  padding: "3px 10px",
                  marginBottom: 20,
                  alignSelf: "flex-start",
                }}
              >
                {plan.badge}
              </div>

              <h3 style={{ fontSize: 22, fontWeight: 800, color: "#fff", margin: "0 0 4px" }}>{plan.name}</h3>

              {/* Price */}
              <div style={{ display: "flex", alignItems: "baseline", gap: 4, margin: "16px 0 4px" }}>
                <span style={{ fontSize: 14, color: "rgba(255,255,255,0.6)" }}>¥</span>
                <span style={{ fontSize: 44, fontWeight: 900, color: "#fff", lineHeight: 1 }}>
                  {plan.price.toLocaleString()}
                </span>
                <span style={{ fontSize: 14, color: "rgba(255,255,255,0.4)" }}>/年</span>
              </div>
              <p style={{ fontSize: 13, color: "rgba(255,255,255,0.35)", textDecoration: "line-through", margin: "0 0 20px" }}>
                ¥{plan.originalPrice.toLocaleString()} /年
              </p>

              {/* Divider */}
              <div style={{ height: 1, background: "rgba(255,255,255,0.06)", margin: "0 0 20px" }} />

              {/* Features */}
              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 28px", display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
                {plan.features.map((f, i) => (
                  <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                    <span style={{ color: plan.accentColor, flexShrink: 0, marginTop: 1 }}>✓</span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              {/* CTA — unauthenticated: go to login then pricing */}
              <Link
                href={`/login?redirect=/pricing&plan=${plan.id}`}
                style={{
                  display: "block",
                  width: "100%",
                  padding: "14px",
                  borderRadius: 12,
                  border: plan.popular ? "none" : "1px solid rgba(107,78,255,0.4)",
                  background: plan.popular
                    ? "linear-gradient(135deg, #6B4EFF, #9B6BFF)"
                    : "transparent",
                  color: "#fff",
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                  textDecoration: "none",
                  textAlign: "center",
                  boxSizing: "border-box",
                }}
              >
                订阅 {plan.name}
              </Link>
            </div>
          ))}
        </div>

        <p style={{ textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.3)", marginTop: 32 }}>
          需要定制方案？
          <a href="mailto:support@szyqai.com" style={{ color: "#6B4EFF", marginLeft: 4 }}>联系我们</a>
        </p>
      </div>
    </section>
  );
}

function FooterSection() {
  return (
    <footer
      style={{
        borderTop: "1px solid rgba(255,255,255,0.06)",
        padding: "48px 40px",
        fontFamily: "'Noto Sans SC', sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1100,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: "linear-gradient(135deg, #1a0a40, #2d1a7a)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 16,
            }}
          >
            🐘
          </div>
          <span style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>SZYQAI</span>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          {["隐私政策", "服务条款", "帮助中心"].map(link => (
            <a key={link} href="#" style={{ fontSize: 13, color: "rgba(255,255,255,0.35)", textDecoration: "none" }}>
              {link}
            </a>
          ))}
        </div>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.25)", margin: 0 }}>
          © 2025 SZYQAI. 保留所有权利。
        </p>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  const pricingRef = useRef<HTMLElement | null>(null);

  function scrollToPricing() {
    pricingRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div style={{ background: "#0d0d1a", minHeight: "100vh", color: "#fff" }}>
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>
      <NavBar onPricingClick={scrollToPricing} />
      <HeroSection />
      <FeaturesSection />
      <ToolsSection />
      <PricingSection innerRef={pricingRef} />
      <FooterSection />
    </div>
  );
}
