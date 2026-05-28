"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

// ── Media assets ──────────────────────────────────────────────────────────────

const CONTENT_DEMOS: Record<string, { video?: string; img?: string; tags: string[] }> = {
  "电商内容": {
    video: "https://agent-1404002717.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-05-19/b55f55f40e76443bb333b457cf81e0fd.mp4",
    img: "https://agent-1404002717.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-05-20/420a123dc49246c4aa2de9eeee90fa0a.png",
    tags: ["产品主图", "详情页生成", "多语言翻译", "A+页面制作"],
  },
  "广告营销": {
    video: "https://dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com/static_file/2026-04-13/c3eed32567204c599784e2f7b99005e4.mp4",
    img: "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-15/2dc1ecd655774deb8f5871fb0a78b84e.png",
    tags: ["广告创意", "营销海报", "社交推广", "多平台适配"],
  },
};

const GALLERY_IMGS = [
  "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-17/93f5e132c44a43c6abc7b3bb197cd412.png?imageMogr2/format/webp/quality/80",
  "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-17/45367e50d7514dc49c5e2acbf158e28a.png?imageMogr2/format/webp/quality/80",
  "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-17/a45526055db14dce8927c8d92fa22830.png?imageMogr2/format/webp/quality/80",
];

const AI_TOOLS = ["智能延展","图片翻译","局部重绘","AI 超清","AI 抠图","无损放大","场景替换","商品换色"];

const TOOL_DEMOS: Record<string, string> = {
  "智能延展": "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-16/45473045fd3f486bb27eaf1afc91fef7.png?imageMogr2/format/webp/quality/80",
  "图片翻译": "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-16/42f967614b1f4494b9d43b21f6a5a732.png?imageMogr2/format/webp/quality/80",
  "局部重绘": "https://agent-1312672019.cos.ap-guangzhou.myqcloud.com/cos_static_file/2026-04-16/33a51234aa8e420b8824d77d383d61e8.png?imageMogr2/format/webp/quality/80",
};

const ADVANTAGES = [
  { title: "垂直电商深度训练", sub: "比通用AI更懂电商转化逻辑" },
  { title: "海量电商资源", sub: "200万+电商数据 + 50万+高转化实测数据" },
  { title: "主体保真", sub: "商品不变形，可用率高达98%以上" },
  { title: "全流程赋能", sub: "从策划文案到AI出图，一站式完成" },
  { title: "极低交付成本", sub: "1分钟出图，解放专业设计团队" },
];

const REVIEWS = [
  { text: "作为小卖家，雇不起专业设计师，这个 AI 简直是救星！生成的详情页排版、配色都很高级，转化率比之前自己瞎做的高多了！", author: "女装电商品牌" },
  { text: "天哪，产品描述比我预想的好太多了！AI自动提炼卖点，配图也精准，感觉它比我自己还了解我的货。", author: "3C数码卖家" },
  { text: "真的惊艳！我只输入了几个关键词，AI生成了完整的详情页文案和图片，而且描述超级精准，比我预想的好太多了！", author: "家居电商品牌" },
];

// Stats data defined outside component — referenced by counter animation
const STATS_DATA = [
  { target: 200, suffix: "万+", label: "图片生成量" },
  { target: 10000, suffix: "+", label: "卖家用户" },
  { target: 98, suffix: "%", label: "可用率" },
  { target: 9, suffix: "+", label: "AI工具" },
];

// Marquee platforms
const MARQUEE_PLATFORMS = ["Amazon", "Temu", "Shopee", "TikTok Shop", "Lazada", "速卖通", "eBay", "Shopify"];

// ── Nav ───────────────────────────────────────────────────────────────────────
function NavBar({ onPricingClick }: { onPricingClick: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", h);
    return () => window.removeEventListener("scroll", h);
  }, []);

  return (
    <nav style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 100,
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "0 48px", height: 60,
      background: scrolled ? "rgba(6,6,18,0.92)" : "transparent",
      backdropFilter: scrolled ? "blur(16px)" : "none",
      borderBottom: scrolled ? "1px solid rgba(255,255,255,0.06)" : "none",
      transition: "all 0.3s", fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{
          width: 32, height: 32, borderRadius: 8,
          background: "linear-gradient(135deg, #1a0a40, #3b1f8c)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 0 14px rgba(107,78,255,0.5)",
        }}>
          <span style={{ fontSize: 17 }}>🐘</span>
        </div>
        <span style={{ fontSize: 16, fontWeight: 800, color: "#fff", letterSpacing: 0.3 }}>SZYQAI</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
        {[["首页","#hero"],["核心功能","#features"],["AI工具","#tools"]].map(([l,h]) => (
          <a key={l} href={h} style={{ fontSize: 14, color: "rgba(255,255,255,0.65)", textDecoration: "none" }}
            onMouseEnter={e => (e.currentTarget.style.color="#fff")}
            onMouseLeave={e => (e.currentTarget.style.color="rgba(255,255,255,0.65)")}>{l}</a>
        ))}
        <button onClick={onPricingClick} style={{ fontSize: 14, color: "rgba(255,255,255,0.65)", background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit" }}
          onMouseEnter={e => (e.currentTarget.style.color="#fff")}
          onMouseLeave={e => (e.currentTarget.style.color="rgba(255,255,255,0.65)")}>版本定价</button>
      </div>

      <Link href="/login" style={{
        padding: "8px 24px", background: "linear-gradient(135deg,#6B4EFF,#9B6BFF)",
        borderRadius: 8, color: "#fff", fontSize: 14, fontWeight: 700,
        textDecoration: "none", boxShadow: "0 4px 16px rgba(107,78,255,0.35)",
      }}>登录</Link>
    </nav>
  );
}

// ── Hero ──────────────────────────────────────────────────────────────────────
function HeroSection() {
  const router = useRouter();
  const [input, setInput] = useState("");

  return (
    <section id="hero" style={{ position: "relative", height: "100vh", overflow: "hidden", fontFamily: "'Noto Sans SC', sans-serif" }}>
      <style>{`
        @keyframes aurora1 {
          0%,100% { transform: translate(0%,0%) scale(1); opacity:0.7; }
          50% { transform: translate(-4%,3%) scale(1.08); opacity:0.9; }
        }
        @keyframes aurora2 {
          0%,100% { transform: translate(0%,0%) scale(1); opacity:0.5; }
          50% { transform: translate(5%,-3%) scale(1.1); opacity:0.75; }
        }
        @keyframes aurora3 {
          0%,100% { transform: translate(0%,0%) scale(1); opacity:0.4; }
          33% { transform: translate(-3%,5%) scale(1.05); opacity:0.65; }
          66% { transform: translate(4%,-2%) scale(0.95); opacity:0.5; }
        }
        @keyframes shimmerText {
          0% { background-position: 0% center; }
          50% { background-position: 100% center; }
          100% { background-position: 0% center; }
        }
        .hero-shimmer {
          background: linear-gradient(90deg, #7DF9FF 0%, #6B4EFF 20%, #FF6EC7 40%, #7DF9FF 60%, #6B4EFF 80%, #FF6EC7 100%);
          background-size: 300% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          animation: shimmerText 5s ease-in-out infinite;
        }
      `}</style>

      {/* Deep space base */}
      <div style={{ position: "absolute", inset: 0, background: "#020210" }} />

      {/* Aurora layer 1 — green/teal */}
      <div style={{
        position: "absolute", top: "-10%", left: "-10%", width: "120%", height: "70%",
        background: "radial-gradient(ellipse 80% 50% at 50% 30%, rgba(0,220,130,0.28) 0%, rgba(0,180,100,0.12) 40%, transparent 70%)",
        animation: "aurora1 12s ease-in-out infinite",
        filter: "blur(32px)",
      }} />
      {/* Aurora layer 2 — cyan/blue */}
      <div style={{
        position: "absolute", top: "5%", left: "20%", width: "100%", height: "60%",
        background: "radial-gradient(ellipse 70% 40% at 40% 20%, rgba(0,200,255,0.2) 0%, rgba(0,120,200,0.1) 40%, transparent 65%)",
        animation: "aurora2 16s ease-in-out infinite",
        filter: "blur(40px)",
      }} />
      {/* Aurora layer 3 — purple accent */}
      <div style={{
        position: "absolute", top: "0%", right: "0%", width: "80%", height: "55%",
        background: "radial-gradient(ellipse 60% 35% at 70% 15%, rgba(107,78,255,0.2) 0%, rgba(155,107,255,0.08) 45%, transparent 70%)",
        animation: "aurora3 20s ease-in-out infinite",
        filter: "blur(36px)",
      }} />
      {/* Stars scatter */}
      <div style={{
        position: "absolute", inset: 0,
        backgroundImage: "radial-gradient(1px 1px at 15% 20%, rgba(255,255,255,0.6) 0%, transparent 100%), radial-gradient(1px 1px at 35% 8%, rgba(255,255,255,0.5) 0%, transparent 100%), radial-gradient(1px 1px at 55% 15%, rgba(255,255,255,0.4) 0%, transparent 100%), radial-gradient(1px 1px at 75% 5%, rgba(255,255,255,0.6) 0%, transparent 100%), radial-gradient(1px 1px at 90% 25%, rgba(255,255,255,0.3) 0%, transparent 100%), radial-gradient(1.5px 1.5px at 25% 40%, rgba(255,255,255,0.3) 0%, transparent 100%), radial-gradient(1px 1px at 65% 35%, rgba(255,255,255,0.4) 0%, transparent 100%), radial-gradient(1px 1px at 45% 50%, rgba(255,255,255,0.2) 0%, transparent 100%)",
      }} />
      {/* Bottom fade to page background */}
      <div style={{
        position: "absolute", inset: 0,
        background: "linear-gradient(to bottom, transparent 50%, rgba(6,6,18,0.7) 80%, #060612 100%)",
      }} />

      {/* Content */}
      <div style={{
        position: "relative", zIndex: 10, height: "100%",
        display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
        paddingTop: 60, paddingBottom: 80,
      }}>
        {/* Badge */}
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 8,
          background: "rgba(255,255,255,0.08)", backdropFilter: "blur(8px)",
          border: "1px solid rgba(255,255,255,0.15)",
          borderRadius: 999, padding: "6px 18px", marginBottom: 32,
        }}>
          <span style={{ fontSize: 13, color: "rgba(255,255,255,0.9)", fontWeight: 500 }}>SZYQAI · GPT Image 2 + Veo3 模型驱动</span>
        </div>

        {/* Headline */}
        <h1 style={{
          fontSize: "clamp(40px,5.5vw,72px)", fontWeight: 900,
          lineHeight: 1.1, color: "#fff", textAlign: "center",
          margin: "0 0 20px", letterSpacing: -1, maxWidth: 800,
        }}>
          零门槛出图提效<br/>
          <span className="hero-shimmer">跨境电商生产力</span>
        </h1>

        <p style={{ fontSize: 16, color: "rgba(255,255,255,0.6)", marginBottom: 44, textAlign: "center" }}>
          一键生成主图、详情页、爆款视频 · 支持 Amazon、Temu、Shopee、TikTok Shop
        </p>

        {/* Input bar */}
        <div style={{
          display: "flex", gap: 0, alignItems: "center",
          background: "rgba(255,255,255,0.08)", backdropFilter: "blur(12px)",
          border: "1px solid rgba(255,255,255,0.15)",
          borderRadius: 14, padding: "8px 8px 8px 20px",
          width: "min(580px, 90vw)",
        }}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && router.push("/login")}
            placeholder="输入产品名称和卖点，如：无线耳机，主动降噪，地铁通勤"
            style={{
              flex: 1, background: "none", border: "none", outline: "none",
              color: "#fff", fontSize: 14, fontFamily: "'Noto Sans SC', sans-serif",
            }}
          />
          <button
            onClick={() => router.push("/login")}
            style={{
              background: "linear-gradient(135deg,#6B4EFF,#9B6BFF)",
              color: "#fff", border: "none", borderRadius: 10,
              padding: "11px 28px", fontSize: 14, fontWeight: 700,
              cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
            }}
          >去创作 →</button>
        </div>
      </div>

      {/* Scroll hint */}
      <div style={{
        position: "absolute", bottom: 28, left: "50%", transform: "translateX(-50%)",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
      }}>
        <div style={{ width: 1, height: 48, background: "linear-gradient(to bottom,rgba(107,78,255,0.8),transparent)" }} />
      </div>
    </section>
  );
}

// ── Platform marquee ───────────────────────────────────────────────────────────
function MarqueeSection() {
  // Duplicate for seamless infinite loop
  const items = [...MARQUEE_PLATFORMS, ...MARQUEE_PLATFORMS];
  return (
    <div style={{
      overflow: "hidden",
      borderBottom: "1px solid rgba(255,255,255,0.05)",
      padding: "14px 0",
      background: "rgba(255,255,255,0.015)",
    }}>
      <style>{`
        @keyframes marqueeScroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
      `}</style>
      <div style={{
        display: "flex",
        width: "max-content",
        animation: "marqueeScroll 22s linear infinite",
      }}>
        {items.map((name, i) => (
          <span key={i} style={{
            display: "inline-flex", alignItems: "center", gap: 20,
            padding: "0 28px", fontSize: 13, fontWeight: 600,
            color: "rgba(255,255,255,0.28)",
            fontFamily: "'Noto Sans SC', sans-serif",
            whiteSpace: "nowrap",
          }}>
            {name}
            <span style={{ width: 4, height: 4, borderRadius: "50%", background: "rgba(107,78,255,0.4)", display: "inline-block", flexShrink: 0 }} />
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Stats bar (animated counters) ─────────────────────────────────────────────
function StatsBar() {
  const [counts, setCounts] = useState(STATS_DATA.map(() => 0));
  const startedRef = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || startedRef.current) return;
      startedRef.current = true;
      STATS_DATA.forEach((stat, idx) => {
        const duration = 1600;
        const startTime = performance.now();
        const tick = (now: number) => {
          const elapsed = now - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setCounts(prev => {
            const next = [...prev];
            next[idx] = Math.round(stat.target * eased);
            return next;
          });
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} style={{
      background: "rgba(255,255,255,0.03)", borderBottom: "1px solid rgba(255,255,255,0.06)",
      display: "flex", justifyContent: "center", gap: 80, padding: "28px 0",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      {STATS_DATA.map((s, i) => (
        <div key={s.label} style={{ textAlign: "center" }}>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#fff", letterSpacing: -0.5 }}>
            {counts[i].toLocaleString()}{s.suffix}
          </div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 5 }}>{s.label}</div>
        </div>
      ))}
    </div>
  );
}

// ── Content demos ─────────────────────────────────────────────────────────────
function ContentSection() {
  const [active, setActive] = useState("电商内容");
  const demo = CONTENT_DEMOS[active];
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  }, [active]);

  return (
    <section id="features" style={{
      padding: "96px 48px", maxWidth: 1100, margin: "0 auto",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <p style={{ fontSize: 12, color: "#6B4EFF", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>两大核心模块</p>
      <h2 style={{ fontSize: 40, fontWeight: 900, color: "#fff", textAlign: "center", margin: "0 0 48px" }}>
        满足全场景AI创作需求
      </h2>

      {/* Tab row */}
      <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 32 }}>
        {Object.keys(CONTENT_DEMOS).map(tab => (
          <button key={tab} onClick={() => setActive(tab)} style={{
            padding: "9px 24px", borderRadius: 999,
            background: active === tab ? "rgba(107,78,255,0.2)" : "rgba(255,255,255,0.04)",
            border: `1px solid ${active === tab ? "#6B4EFF" : "rgba(255,255,255,0.1)"}`,
            color: active === tab ? "#fff" : "rgba(255,255,255,0.55)",
            fontSize: 14, fontWeight: active === tab ? 700 : 400,
            cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
          }}>{tab}</button>
        ))}
      </div>

      {/* Section label under tab */}
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", marginBottom: 12 }}>
          {active === "电商内容"
            ? "AI智能生成产品主图、详情页、A+页面、多语言翻译，提升转化率"
            : "AI生产视频工具、营销创意、社媒广告矩阵，多平台适配"}
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
          {demo.tags.map(tag => (
            <span key={tag} style={{
              fontSize: 12, color: "rgba(255,255,255,0.6)",
              background: "rgba(107,78,255,0.1)", border: "1px solid rgba(107,78,255,0.2)",
              borderRadius: 6, padding: "4px 12px",
            }}>{tag}</span>
          ))}
        </div>
      </div>

      {/* Demo media card */}
      <div style={{
        borderRadius: 20, overflow: "hidden",
        border: "1px solid rgba(255,255,255,0.08)",
        background: "#0a0a18",
        position: "relative", minHeight: 400,
      }}>
        {demo.video ? (
          <video
            ref={videoRef}
            key={active}
            autoPlay muted loop playsInline
            style={{ width: "100%", display: "block", maxHeight: 520, objectFit: "cover" }}
          >
            <source src={demo.video} type="video/mp4" />
          </video>
        ) : (
          <img src={demo.img} alt={active} style={{ width: "100%", display: "block", objectFit: "cover" }} />
        )}
        {/* Bottom overlay with CTA */}
        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "linear-gradient(to top,rgba(6,6,18,0.95) 0%,transparent 100%)",
          padding: "40px 32px 28px",
          display: "flex", alignItems: "flex-end", justifyContent: "space-between",
        }}>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)" }}>
            {active === "电商内容" ? "输入产品信息，智能生成商品主图" : "输入创意简报，自动生成广告内容"}
          </div>
          <Link href="/login" style={{
            padding: "9px 22px", background: "linear-gradient(135deg,#6B4EFF,#9B6BFF)",
            borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 700, textDecoration: "none",
          }}>去创作</Link>
        </div>
      </div>
    </section>
  );
}

// ── AI Tools section ──────────────────────────────────────────────────────────
function ToolsSection() {
  const [active, setActive] = useState("智能延展");
  const demoSrc = TOOL_DEMOS[active] ?? Object.values(TOOL_DEMOS)[0];

  return (
    <section id="tools" style={{
      padding: "96px 48px",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#FF6EC7", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>AI工具</p>
        <h2 style={{ fontSize: 40, fontWeight: 900, color: "#fff", textAlign: "center", margin: "0 0 8px" }}>
          专业 AI <span style={{ background: "linear-gradient(90deg,#6B4EFF,#FF6EC7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>创作工具</span>
        </h2>
        <p style={{ textAlign: "center", color: "rgba(255,255,255,0.45)", fontSize: 15, marginBottom: 40 }}>
          适配Amazon、Temu等跨境电商平台
        </p>

        {/* Tool tab strip */}
        <div style={{ display: "flex", justifyContent: "center", gap: 6, flexWrap: "wrap", marginBottom: 36 }}>
          {AI_TOOLS.map(tool => (
            <button key={tool} onClick={() => setActive(tool)} style={{
              padding: "8px 18px", borderRadius: 999,
              background: active === tool ? "rgba(107,78,255,0.2)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${active === tool ? "#6B4EFF" : "rgba(255,255,255,0.08)"}`,
              color: active === tool ? "#fff" : "rgba(255,255,255,0.5)",
              fontSize: 13, fontWeight: active === tool ? 600 : 400,
              cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
            }}>{tool}</button>
          ))}
        </div>

        {/* Demo preview */}
        <div style={{
          borderRadius: 20, overflow: "hidden",
          border: "1px solid rgba(255,255,255,0.08)",
          background: "#080814",
        }}>
          <img
            key={demoSrc}
            src={demoSrc}
            alt={active}
            style={{ width: "100%", display: "block", maxHeight: 560, objectFit: "contain", background: "#080814" }}
          />
        </div>
      </div>
    </section>
  );
}

// ── Gallery ───────────────────────────────────────────────────────────────────
function GallerySection() {
  const [category, setCategory] = useState("饰品配件");
  return (
    <section style={{
      padding: "96px 48px",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#FFD700", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>案例</p>
        <h2 style={{ fontSize: 40, fontWeight: 900, color: "#fff", textAlign: "center", margin: "0 0 8px" }}>
          AI全链路赋能
        </h2>
        <h3 style={{ fontSize: 40, fontWeight: 900, textAlign: "center", margin: "0 0 36px",
          background: "linear-gradient(90deg,#6B4EFF,#FF6EC7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
        }}>生成专业级商品内容</h3>

        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 36 }}>
          <input
            readOnly value={`生成${category}的详情页`}
            style={{
              padding: "10px 20px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.1)",
              background: "rgba(255,255,255,0.05)", color: "#fff", fontSize: 13,
              fontFamily: "'Noto Sans SC', sans-serif", outline: "none", width: 220,
            }}
          />
          <button
            onClick={() => {}}
            style={{
              padding: "10px 18px", borderRadius: 10, border: "1px solid rgba(107,78,255,0.4)",
              background: "transparent", color: "#9B6BFF", fontSize: 13,
              cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >+ 更换类目</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
          {GALLERY_IMGS.map((src, i) => (
            <div key={i} style={{ borderRadius: 14, overflow: "hidden", border: "1px solid rgba(255,255,255,0.06)" }}>
              <img src={src} alt={`案例${i+1}`} style={{ width: "100%", display: "block", objectFit: "cover", aspectRatio: "1" }} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Tech section ──────────────────────────────────────────────────────────────
function TechSection() {
  return (
    <section style={{
      padding: "96px 48px",
      background: "rgba(107,78,255,0.03)",
      borderTop: "1px solid rgba(255,255,255,0.05)",
      borderBottom: "1px solid rgba(255,255,255,0.05)",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", gap: 80, alignItems: "center" }}>
        {/* Left: text */}
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 12, color: "#6B4EFF", fontWeight: 700, letterSpacing: 3, marginBottom: 12 }}>核心技术</p>
          <h2 style={{ fontSize: 36, fontWeight: 900, color: "#fff", lineHeight: 1.2, margin: "0 0 32px" }}>
            基于GPT Image 2<br/>垂直行业模型<br/>
            <span style={{ background: "linear-gradient(90deg,#6B4EFF,#FF6EC7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
              深度理解商品卖点逻辑
            </span>
          </h2>

          {[
            { title: "顶级模型（精准可控生成）", desc: "GPT Image 2 + Veo3 双引擎，确保产品主体一致性，强大的画面控制，生成即卖货" },
            { title: "专业知识体系（垂直电商飞轮）", desc: "内置多平台视觉规则，模型不仅懂画面，更懂「卖货逻辑」" },
            { title: "实时热点RAG（高转化）", desc: "AI搜索Amazon/TikTok实时数据，生成内容自动命中当季热搜关键词" },
          ].map((item, i) => (
            <div key={i} style={{ display: "flex", gap: 16, marginBottom: 24 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 8, background: "rgba(107,78,255,0.2)",
                border: "1px solid rgba(107,78,255,0.3)", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 13, color: "#9B6BFF", fontWeight: 700,
              }}>{i+1}</div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>{item.title}</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", lineHeight: 1.6 }}>{item.desc}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Right: model diagram */}
        <div style={{ width: 360, flexShrink: 0 }}>
          <div style={{
            position: "relative", width: 320, height: 320, margin: "0 auto",
          }}>
            {/* Center circle */}
            <div style={{
              position: "absolute", top: "50%", left: "50%",
              transform: "translate(-50%,-50%)",
              width: 110, height: 110, borderRadius: "50%",
              background: "linear-gradient(135deg,#1a0a40,#3b1f8c)",
              border: "2px solid rgba(107,78,255,0.6)",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              boxShadow: "0 0 40px rgba(107,78,255,0.3)",
              zIndex: 2,
            }}>
              <div style={{ fontSize: 13, fontWeight: 900, color: "#fff" }}>GPT</div>
              <div style={{ fontSize: 11, fontWeight: 900, color: "#9B6BFF" }}>IMAGE 2</div>
            </div>
            {/* Orbit ring */}
            <div style={{
              position: "absolute", top: "50%", left: "50%",
              transform: "translate(-50%,-50%)",
              width: 280, height: 280, borderRadius: "50%",
              border: "1px solid rgba(107,78,255,0.15)",
            }} />
            {/* Satellite nodes */}
            {[
              { label: "LORA微调", angle: 320 },
              { label: "ControlNet", angle: 200 },
              { label: "NLP引擎", angle: 60 },
              { label: "电商知识库", angle: 130 },
            ].map(node => {
              const rad = (node.angle * Math.PI) / 180;
              const r = 130;
              const x = 160 + r * Math.cos(rad) - 48;
              const y = 160 + r * Math.sin(rad) - 16;
              return (
                <div key={node.label} style={{
                  position: "absolute", left: x, top: y,
                  background: "rgba(107,78,255,0.15)", border: "1px solid rgba(107,78,255,0.3)",
                  borderRadius: 8, padding: "5px 12px",
                  fontSize: 12, color: "#9B6BFF", fontWeight: 600, whiteSpace: "nowrap",
                }}>{node.label}</div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Advantages (glassmorphism cards) ──────────────────────────────────────────
function AdvantagesSection() {
  return (
    <section style={{ padding: "96px 48px", fontFamily: "'Noto Sans SC', sans-serif" }}>
      <style>{`
        @keyframes glowPulse {
          0%, 100% { box-shadow: 0 0 20px rgba(107,78,255,0.15), inset 0 0 20px rgba(107,78,255,0.03); }
          50% { box-shadow: 0 0 32px rgba(107,78,255,0.3), inset 0 0 24px rgba(107,78,255,0.06); }
        }
        .glass-card {
          background: rgba(107,78,255,0.04);
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 14px;
          padding: 24px 18px;
          text-align: center;
          transition: border-color 0.25s, transform 0.25s, box-shadow 0.25s;
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          cursor: default;
        }
        .glass-card:hover {
          border-color: rgba(107,78,255,0.55);
          transform: translateY(-3px);
          animation: glowPulse 2s ease-in-out infinite;
        }
      `}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#00D4AA", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>核心优势</p>
        <h2 style={{ fontSize: 40, fontWeight: 900, color: "#fff", textAlign: "center", margin: "0 0 8px" }}>10W+ 用户</h2>
        <p style={{ textAlign: "center", color: "rgba(255,255,255,0.45)", fontSize: 15, marginBottom: 48 }}>
          使用 SZYQAI 来提升店铺转化率
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 16 }}>
          {ADVANTAGES.map((a, i) => (
            <div key={i} className="glass-card">
              <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 6 }}>{a.title}</div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", lineHeight: 1.5 }}>{a.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Reviews ───────────────────────────────────────────────────────────────────
function ReviewsSection() {
  return (
    <section style={{
      padding: "80px 48px",
      background: "rgba(107,78,255,0.03)",
      borderTop: "1px solid rgba(255,255,255,0.05)",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
        {REVIEWS.map((r, i) => (
          <div key={i} style={{
            background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)",
            borderRadius: 16, padding: "28px 24px",
          }}>
            <p style={{ fontSize: 14, color: "rgba(255,255,255,0.65)", lineHeight: 1.7, margin: "0 0 20px" }}>
              &ldquo;{r.text}&rdquo;
            </p>
            <div style={{ fontSize: 13, color: "#9B6BFF", fontWeight: 600 }}>{r.author}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Pricing section (for scroll-to from nav) ──────────────────────────────────
const PLANS = [
  { id:"basic", name:"基础版", badge:"7.9折", price:1980, originalPrice:2500, accentColor:"#9B6BFF", popular:false,
    features:["获得 25,000 算力","可生成约 2,500 张图片","团队 5 个席位","5 个品牌模型","同时进行 3 个任务","GPT Image 2 图片生成","套餐到期算力封存，续费继续使用"] },
  { id:"pro", name:"专业版", badge:"最受欢迎", price:4980, originalPrice:6550, accentColor:"#6B4EFF", popular:true,
    features:["获得 65,500 算力","可生成约 6,550 张图片","团队 20 个席位","15 个品牌模型","同时进行 8 个任务","GPT Image 2 + Veo3 视频生成","套餐到期算力封存，续费继续使用"] },
  { id:"enterprise", name:"旗舰版", badge:"6.9折", price:9980, originalPrice:14460, accentColor:"#FF6EC7", popular:false,
    features:["获得 144,600 算力","可生成约 14,460 张图片","团队 50 个席位","30 个品牌模型","同时进行 20 个任务","全模型支持 + 优先队列","套餐到期算力封存，续费继续使用"] },
];

function PricingSection({ innerRef }: { innerRef?: React.RefObject<HTMLElement | null> }) {
  return (
    <section ref={innerRef} id="pricing" style={{ padding: "96px 48px", fontFamily: "'Noto Sans SC', sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#FFD700", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>版本定价</p>
        <h2 style={{ fontSize: 40, fontWeight: 900, color: "#fff", textAlign: "center", margin: "0 0 8px" }}>灵活的VIP会员套餐</h2>
        <p style={{ textAlign: "center", color: "rgba(255,255,255,0.45)", fontSize: 15, marginBottom: 52 }}>满足个人与团队需求，套餐到期算力封存，续费可继续使用</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
          {PLANS.map(plan => (
            <div key={plan.id} style={{
              background: plan.popular ? "linear-gradient(135deg,rgba(107,78,255,0.15),rgba(107,78,255,0.05))" : "rgba(255,255,255,0.02)",
              border: `1px solid ${plan.popular ? "rgba(107,78,255,0.5)" : "rgba(255,255,255,0.08)"}`,
              borderRadius: 20, padding: "32px 28px", display: "flex", flexDirection: "column",
            }}>
              <span style={{
                display:"inline-block", background: plan.popular ? "#6B4EFF" : "rgba(255,255,255,0.07)",
                color: plan.popular ? "#fff" : "rgba(255,255,255,0.55)",
                fontSize:11, fontWeight:700, borderRadius:6, padding:"3px 10px", marginBottom:16, alignSelf:"flex-start",
              }}>{plan.badge}</span>
              <h3 style={{ fontSize:20, fontWeight:800, color:"#fff", margin:"0 0 12px" }}>{plan.name}</h3>
              <div style={{ display:"flex", alignItems:"baseline", gap:4, marginBottom:4 }}>
                <span style={{ fontSize:13, color:"rgba(255,255,255,0.5)" }}>¥</span>
                <span style={{ fontSize:40, fontWeight:900, lineHeight:1, color:"#fff" }}>{plan.price.toLocaleString()}</span>
                <span style={{ fontSize:13, color:"rgba(255,255,255,0.4)" }}>/年</span>
              </div>
              <p style={{ fontSize:12, color:"rgba(255,255,255,0.3)", textDecoration:"line-through", margin:"0 0 16px" }}>¥{plan.originalPrice.toLocaleString()} /年</p>
              <div style={{ height:1, background:"rgba(255,255,255,0.06)", margin:"0 0 16px" }} />
              <ul style={{ listStyle:"none", padding:0, margin:"0 0 24px", display:"flex", flexDirection:"column", gap:9, flex:1 }}>
                {plan.features.map((f,i) => (
                  <li key={i} style={{ display:"flex", alignItems:"flex-start", gap:9, fontSize:13, color:"rgba(255,255,255,0.65)" }}>
                    <span style={{ color:plan.accentColor, flexShrink:0 }}>✓</span>{f}
                  </li>
                ))}
              </ul>
              <Link href={`/login?redirect=/pricing&plan=${plan.id}`} style={{
                display:"block", width:"100%", padding:"13px", borderRadius:10, boxSizing:"border-box",
                border: plan.popular ? "none" : "1px solid rgba(107,78,255,0.35)",
                background: plan.popular ? "linear-gradient(135deg,#6B4EFF,#9B6BFF)" : "transparent",
                color:"#fff", fontSize:14, fontWeight:700, cursor:"pointer",
                textDecoration:"none", textAlign:"center", fontFamily:"'Noto Sans SC', sans-serif",
              }}>订阅 {plan.name}</Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Footer ────────────────────────────────────────────────────────────────────
function Footer() {
  return (
    <footer style={{
      borderTop: "1px solid rgba(255,255,255,0.06)",
      padding: "40px 48px", fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 28, height: 28, borderRadius: 7, background: "linear-gradient(135deg,#1a0a40,#3b1f8c)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>🐘</div>
          <span style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>SZYQAI</span>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          {["隐私政策","服务条款","帮助中心"].map(l => (
            <a key={l} href="#" style={{ fontSize: 13, color: "rgba(255,255,255,0.35)", textDecoration: "none" }}>{l}</a>
          ))}
        </div>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.25)", margin: 0 }}>© 2025 SZYQAI. 保留所有权利。</p>
      </div>
    </footer>
  );
}

// ── Root export ───────────────────────────────────────────────────────────────
export default function LandingPage() {
  const pricingRef = useRef<HTMLElement | null>(null);

  return (
    <div style={{ background: "#060612", minHeight: "100vh", color: "#fff" }}>
      <NavBar onPricingClick={() => pricingRef.current?.scrollIntoView({ behavior: "smooth" })} />
      <HeroSection />
      <MarqueeSection />
      <StatsBar />
      <ContentSection />
      <ToolsSection />
      <GallerySection />
      <TechSection />
      <AdvantagesSection />
      <ReviewsSection />
      <PricingSection innerRef={pricingRef} />
      <Footer />
    </div>
  );
}
