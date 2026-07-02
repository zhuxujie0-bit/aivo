"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";

// ---- Brand lock ----
const BG = "var(--et-bg)";
const CARD = "var(--et-surface)";
const PURPLE = "var(--et-accent)";
const PURPLE_LITE = "var(--et-accent-soft)";
const FONT = "'Noto Sans SC', 'PingFang SC', sans-serif";

// ── Topup 种子清单 ──
// 仅在 /api/payment/packages?type=topup 返回空（库/迁移未就绪）时用于展示。
// 种子 id 为占位符（真实 id 为服务端随机 UUID），故回退态下支付禁用。
const SEED_TOPUP: PkgView[] = [
  { packageId: "", title: "标准包", amountFen: 4900, credits: 600 },
  { packageId: "", title: "专业包", amountFen: 9900, credits: 1300 },
];

// 体验包（¥9.90）已下线：即使历史目录仍返回它，前端也过滤掉，不展示/不可购买。
const isRetiredPack = (p: PkgView) => p.title === "体验包" || p.amountFen === 990;

// 限购套餐（每位用户仅可购买一次）——与服务端 credits.ts BUY_ONCE_PACK_TITLES 保持一致。
const BUY_ONCE_TITLES = ["标准包", "专业包"];

// ── VIP 订阅方案（卡片文案/特性来源，价格与 type=plan 套餐通过 title 匹配）──
const PLANS = [
  {
    id: "basic",
    name: "基础版",
    badge: "7.9折",
    audience: "适合个人卖家起步",
    price: 980,
    originalPrice: 1380,
    credits: 25000,
    monthlyPrice: 99,
    monthlyCredits: 2000,
    popular: false,
    features: [
      "获得 25,000 算力",
      "可生成约 2,500 张图片",
      "同时进行 3 个任务",
      "套餐到期算力封存，续费继续使用",
    ],
  },
  {
    id: "pro",
    name: "专业版",
    badge: "最受欢迎",
    audience: "适合独立店主 / 团队",
    price: 4980,
    originalPrice: 6550,
    credits: 65500,
    monthlyPrice: 499,
    monthlyCredits: 5500,
    popular: true,
    features: [
      "获得 65,500 算力",
      "可生成约 6,550 张图片",
      "同时进行 8 个任务",
      "套餐到期算力封存，续费继续使用",
    ],
  },
  {
    id: "enterprise",
    name: "旗舰版",
    badge: "6.9折",
    audience: "适合规模化电商团队",
    price: 9980,
    originalPrice: 14460,
    credits: 144600,
    monthlyPrice: 999,
    monthlyCredits: 12000,
    popular: false,
    features: [
      "获得 144,600 算力",
      "可生成约 14,460 张图片",
      "同时进行 20 个任务",
      "套餐到期算力封存，续费继续使用",
    ],
  },
];

const TEST_PLAN_NAME = "测试套餐";

interface PkgView {
  packageId: string;
  title: string;
  amountFen: number;
  credits: number;
}

interface Profile {
  nickname: string;
  avatarUrl: string;
}

type Tab = "plan" | "topup" | "enterprise";
type Phase = "pick" | "creating" | "polling" | "paid" | "expired" | "error";

interface CreateResp {
  ok?: boolean;
  orderId?: string;
  qrContent?: string;
  error?: string;
}

interface StatusResp {
  status?: "pending" | "paid" | "failed" | "expired";
  balance?: number | null;
  error?: string;
}

const POLL_MS = 2000;
const MAX_POLL_MS = 5 * 60 * 1000; // ~5min，对齐订单 10min 过期窗口

export default function WalletPanel({
  open,
  onClose,
  balance,
  onPaid,
}: {
  open: boolean;
  onClose: () => void;
  balance: number | null;
  onPaid?: (balance: number) => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("plan");
  const [billing, setBilling] = useState<"annual" | "monthly">("annual");
  const [costsOpen, setCostsOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false); // 企业微信「联系咨询」弹窗

  // 套餐目录
  const [topupPkgs, setTopupPkgs] = useState<PkgView[]>([]);
  const [topupLoaded, setTopupLoaded] = useState(false);
  const [planPkgs, setPlanPkgs] = useState<PkgView[]>([]);
  const [planLoaded, setPlanLoaded] = useState(false);
  // 限购套餐：当前用户已支付过的套餐标题（标准包/专业包据此显示「已购买」并禁用）
  const [purchasedTitles, setPurchasedTitles] = useState<string[]>([]);

  // 资料
  const [profile, setProfile] = useState<Profile | null>(null);

  // 共享支付状态机
  const [payOpen, setPayOpen] = useState(false);
  const [payTitle, setPayTitle] = useState("");      // 展示标题
  const [paySubtitle, setPaySubtitle] = useState(""); // 展示副标题
  const [payPackageId, setPayPackageId] = useState("");
  const [phase, setPhase] = useState<Phase>("pick");
  const [errMsg, setErrMsg] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [paidBalance, setPaidBalance] = useState<number | null>(null);
  const [payMethod, setPayMethod] = useState<"alipay" | "wechat">("alipay");

  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollStart = useRef<number>(0);
  const orderIdRef = useRef<string>("");

  const clearPoll = useCallback(() => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  // 加载 topup 目录（空则回退种子展示态）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setTopupLoaded(false);
    fetch("/api/payment/packages?type=topup")
      .then((r) => r.json())
      .then((data: { packages?: PkgView[] }) => {
        if (cancelled) return;
        const raw = Array.isArray(data?.packages) && data.packages.length > 0 ? data.packages : SEED_TOPUP;
        setTopupPkgs(raw.filter((p) => !isRetiredPack(p)));
        setTopupLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setTopupPkgs(SEED_TOPUP);
        setTopupLoaded(true);
      });
    return () => { cancelled = true; };
  }, [open]);

  // 加载 plan 目录（VIP package_type 列未落地前会返回空 —— 优雅降级，不回退种子）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPlanLoaded(false);
    fetch("/api/payment/packages?type=plan")
      .then((r) => r.json())
      .then((data: { packages?: PkgView[] }) => {
        if (cancelled) return;
        setPlanPkgs(Array.isArray(data?.packages) ? data.packages : []);
        setPlanLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setPlanPkgs([]);
        setPlanLoaded(true);
      });
    return () => { cancelled = true; };
  }, [open]);

  // 加载当前用户「已购买」的限购套餐（标准包/专业包 → 显示「已购买」并禁用）。
  // 依赖 phase：支付成功（phase→paid）后自动刷新，按钮即时变为已购买。
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/payment/purchased")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { purchased?: string[] } | null) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.purchased)) setPurchasedTitles(data.purchased);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [open, phase]);

  // 加载用户资料（失败静默，用回退头像/昵称）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/user/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setProfile({ nickname: data.nickname || "用户", avatarUrl: data.avatarUrl || "" });
        // 打开钱包时同步一次真实余额（/api/user/me 现在返回 credits），
        // 通过 onPaid 回流给侧栏 badge + 钱包头部。
        if (typeof data.credits === "number") onPaid?.(data.credits);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [open, onPaid]);

  // 关闭/卸载清理轮询
  useEffect(() => {
    if (!open) clearPoll();
    return () => clearPoll();
  }, [open, clearPoll]);

  const poll = useCallback(() => {
    const orderId = orderIdRef.current;
    if (!orderId) return;
    if (Date.now() - pollStart.current > MAX_POLL_MS) {
      setPhase("expired");
      return;
    }
    fetch(`/api/payment/status?orderId=${encodeURIComponent(orderId)}`)
      .then((r) => r.json())
      .then((data: StatusResp) => {
        if (orderIdRef.current !== orderId) return; // 已重置
        if (data.status === "paid") {
          clearPoll();
          setPaidBalance(typeof data.balance === "number" ? data.balance : null);
          setPhase("paid");
          if (typeof data.balance === "number") onPaid?.(data.balance);
        } else if (data.status === "expired") {
          clearPoll();
          setPhase("expired");
        } else if (data.status === "failed") {
          clearPoll();
          setErrMsg("支付失败，请重新发起");
          setPhase("error");
        } else {
          pollTimer.current = setTimeout(poll, POLL_MS);
        }
      })
      .catch(() => {
        // 网络抖动不直接判失败，继续轮询
        if (orderIdRef.current === orderId) pollTimer.current = setTimeout(poll, POLL_MS);
      });
  }, [clearPoll, onPaid]);

  const createOrder = useCallback(async (packageId: string, provider: "alipay" | "wechat") => {
    if (!packageId) return; // 回退展示态：无真实 packageId 不下单
    setPhase("creating");
    setErrMsg("");
    setQrDataUrl("");
    try {
      const res = await fetch("/api/payment/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId, provider }),
      });
      const data: CreateResp = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.orderId || !data.qrContent) {
        setErrMsg(data.error ? `下单失败：${data.error}` : "下单失败，请重试");
        setPhase("error");
        return;
      }
      // qrContent 渲染成可扫二维码（白底为二维码必需衬底，非品牌色）
      const url = await QRCode.toDataURL(data.qrContent, {
        margin: 1,
        width: 320,
        // QR needs literal hex (not a CSS var); dark module on white substrate.
        color: { dark: "#0a0a0c", light: "#ffffff" },
      });
      orderIdRef.current = data.orderId;
      setQrDataUrl(url);
      setPhase("polling");
      pollStart.current = Date.now();
      clearPoll();
      pollTimer.current = setTimeout(poll, POLL_MS);
    } catch {
      setErrMsg("网络异常，请重试");
      setPhase("error");
    }
  }, [poll, clearPoll]);

  // 打开支付视图并下单
  const startPayment = useCallback((opts: { packageId: string; title: string; subtitle: string }) => {
    clearPoll();
    orderIdRef.current = "";
    setPayPackageId(opts.packageId);
    setPayTitle(opts.title);
    setPaySubtitle(opts.subtitle);
    setQrDataUrl("");
    setErrMsg("");
    setPaidBalance(null);
    setPhase("pick");
    setPayOpen(true);
    createOrder(opts.packageId, payMethod);
  }, [clearPoll, createOrder, payMethod]);

  const closePay = useCallback(() => {
    clearPoll();
    orderIdRef.current = "";
    setPayOpen(false);
    setPhase("pick");
    setQrDataUrl("");
    setErrMsg("");
  }, [clearPoll]);

  // 切换支付渠道 → 用新渠道重新下单（换二维码）
  const switchPayMethod = useCallback((m: "alipay" | "wechat") => {
    setPayMethod((cur) => {
      if (cur === m) return cur;
      clearPoll();
      orderIdRef.current = "";
      createOrder(payPackageId, m);
      return m;
    });
  }, [clearPoll, createOrder, payPackageId]);

  const retryPay = useCallback(() => {
    clearPoll();
    orderIdRef.current = "";
    createOrder(payPackageId, payMethod);
  }, [clearPoll, createOrder, payPackageId, payMethod]);

  // 支付成功后短暂展示再关闭支付视图（保留钱包面板）
  useEffect(() => {
    if (phase !== "paid") return;
    const t = setTimeout(closePay, 1800);
    return () => clearTimeout(t);
  }, [phase, closePay]);

  const handleClose = useCallback(() => {
    closePay();
    onClose();
  }, [closePay, onClose]);

  if (!open) return null;

  const topupFallback = topupLoaded && topupPkgs.every((p) => !p.packageId);

  return (
    <div
      onClick={handleClose}
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(5,5,12,0.78)",
        backgroundImage: "radial-gradient(60% 50% at 50% 30%, rgba(var(--et-accent-rgb),0.18), transparent 70%)",
        backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 24, fontFamily: FONT,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(1040px, 94vw)", maxHeight: "90vh", overflowY: "auto",
          overscrollBehavior: "contain",
          background: CARD, border: "1px solid var(--et-border)",
          borderRadius: 24,
          boxShadow: "0 24px 80px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.02)",
          padding: "32px 36px 40px", position: "relative",
        }}
      >
        {/* Close */}
        <button
          onClick={handleClose}
          aria-label="关闭"
          style={{
            position: "absolute", top: 20, right: 20,
            width: 32, height: 32, borderRadius: "50%",
            background: BG, border: "1px solid var(--et-border)",
            color: "var(--et-text-muted)", fontSize: 17, lineHeight: 1,
            cursor: "pointer", padding: 0, zIndex: 2,
          }}
        >
          ×
        </button>

        {/* Header band */}
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          paddingBottom: 22, borderBottom: "1px solid var(--et-border)", marginBottom: 26,
          gap: 16, flexWrap: "wrap",
        }}>
          {/* Left: profile */}
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{
              width: 44, height: 44, borderRadius: "50%", flexShrink: 0,
              background: profile?.avatarUrl
                ? `center/cover url(${profile.avatarUrl})`
                : "var(--et-surface-3)",
            }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ fontSize: 16, fontWeight: 700, color: "var(--et-text)" }}>
                {profile?.nickname || "用户"}
              </span>
              <span
                onClick={() => { onClose(); router.push("/agent/userCenter"); }}
                style={{ fontSize: 12, color: "var(--et-text-subtle)", cursor: "pointer" }}
              >
                使用明细 ›
              </span>
            </div>
          </div>
          {/* Right: balance */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            <span style={{ fontSize: 12, color: "var(--et-text-subtle)" }}>算力余额</span>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <span style={{ fontSize: 34, fontWeight: 800, color: "var(--et-text)", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
                {balance === null ? "—" : balance.toLocaleString()}
              </span>
              <span style={{ fontSize: 13, color: "var(--et-text-subtle)", marginLeft: 6 }}>算力</span>
            </div>
            <span
              onClick={() => setCostsOpen(true)}
              style={{ fontSize: 12, color: PURPLE_LITE, cursor: "pointer" }}
            >
              功能定价 ›
            </span>
          </div>
        </div>

        {/* Segmented switcher */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 30 }}>
          <div style={{
            display: "inline-flex", padding: 5, borderRadius: 999,
            background: BG, border: "1px solid var(--et-border)",
          }}>
            {([["plan", "个人订阅"], ["topup", "算力包"], ["enterprise", "企业版"]] as const).map(([key, label]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  style={{
                    padding: "10px 20px", borderRadius: 999, fontSize: 14, fontWeight: 600,
                    cursor: "pointer", border: "none", transition: "all 0.2s", fontFamily: FONT,
                    background: active ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))" : "transparent",
                    color: active ? "#fff" : "var(--et-text-subtle)",
                    boxShadow: active ? "0 2px 12px rgba(var(--et-accent-rgb),0.35)" : "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 月付 / 年付 切换(个人订阅 + 企业版 共用;算力包不显示) */}
        {(tab === "plan" || tab === "enterprise") && (
          <div style={{ display: "flex", justifyContent: "center", marginTop: -14, marginBottom: 28 }}>
            <div style={{ display: "inline-flex", padding: 4, borderRadius: 999, background: BG, border: "1px solid var(--et-border)" }}>
              {([["annual", "按年付 · 更省"], ["monthly", "按月付"]] as const).map(([key, label]) => {
                const on = billing === key;
                return (
                  <button
                    key={key}
                    onClick={() => setBilling(key)}
                    style={{
                      padding: "8px 18px", borderRadius: 999, fontSize: 13, fontWeight: 600,
                      cursor: "pointer", border: "none", fontFamily: FONT, whiteSpace: "nowrap",
                      transition: "all 0.2s",
                      background: on ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))" : "transparent",
                      color: on ? "#fff" : "var(--et-text-subtle)",
                      boxShadow: on ? "0 2px 12px rgba(var(--et-accent-rgb),0.35)" : "none",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 个人订阅 tab ── */}
        {tab === "plan" && (
          <>
            <div style={{
              display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 20,
            }}
              className="wallet-plan-grid"
            >
              {[
                ...planPkgs.filter((pkg) => pkg.title === TEST_PLAN_NAME).map((pkg) => ({
                  id: "test",
                  name: TEST_PLAN_NAME,
                  badge: "测试专用",
                  audience: "用于本地/Dev 支付链路测试",
                  price: Math.max(1, Math.round(pkg.amountFen / 100)),
                  originalPrice: Math.max(1, Math.round(pkg.amountFen / 100)),
                  credits: pkg.credits,
                  monthlyPrice: Math.max(1, Math.round(pkg.amountFen / 100)),
                  monthlyCredits: pkg.credits,
                  popular: false,
                  features: [
                    `获得 ${pkg.credits.toLocaleString()} 算力`,
                    "用于测试真实支付与分销返佣",
                    "支付金额低，便于反复验证",
                    "上线前可隐藏或下架",
                  ],
                })),
                ...PLANS,
              ].map((plan) => {
                const isMonthly = billing === "monthly";
                const activePrice = isMonthly ? plan.monthlyPrice : plan.price;
                const activeCredits = isMonthly ? plan.monthlyCredits : plan.credits;
                // 月付套餐在库里以「<名>-月」标题区分;未配置则不可购(优雅降级)。
                const wantTitle = plan.name === TEST_PLAN_NAME ? TEST_PLAN_NAME : isMonthly ? `${plan.name}-月` : plan.name;
                const pkg = planPkgs.find((p) => p.title === wantTitle);
                const buyable = !!pkg?.packageId;
                // 「可生成约 N 张」按商品主图 12 算力/张估算,与「各功能算力消耗」表一致。
                const PER_IMAGE = 12;
                const feats = [
                  `获得 ${activeCredits.toLocaleString()} 算力${isMonthly ? "/月" : ""}`,
                  `${isMonthly ? "每月" : ""}可生成约 ${Math.floor(activeCredits / PER_IMAGE).toLocaleString()} 张图片`,
                  ...plan.features.slice(2),
                ];
                return (
                  <div
                    key={plan.id}
                    className="wallet-card"
                    style={{
                      position: "relative", borderRadius: 20, padding: "28px 24px",
                      display: "flex", flexDirection: "column",
                      background: plan.popular
                        ? "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.14), rgba(var(--et-accent-rgb),0.04))"
                        : "var(--et-surface-2)",
                      border: plan.popular
                        ? "1px solid rgba(var(--et-accent-rgb),0.45)"
                        : "1px solid var(--et-border)",
                      boxShadow: plan.popular
                        ? "0 0 0 1px rgba(var(--et-accent-rgb),0.15), 0 16px 44px rgba(var(--et-accent-rgb),0.16)"
                        : "0 1px 3px rgba(0,0,0,0.25)",
                    }}
                  >
                    {/* Promo ribbon — 折扣徽章仅按年付时显示;「最受欢迎」始终显示 */}
                    {(!isMonthly || plan.popular) && (
                    <span style={{
                      position: "absolute", top: 16, right: 16,
                      padding: "5px 11px", borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: 0.2,
                      background: plan.popular ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))" : "rgba(var(--et-accent-rgb),0.14)",
                      color: plan.popular ? "#fff" : PURPLE_LITE,
                      boxShadow: plan.popular ? "0 4px 14px rgba(var(--et-accent-rgb),0.32)" : "none",
                    }}>
                      {plan.badge}
                    </span>
                    )}

                    {/* Audience tag */}
                    <div style={{ fontSize: 11, color: "var(--et-text-subtle)", letterSpacing: 0.3, marginBottom: 14 }}>
                      {plan.audience}
                    </div>

                    {/* Name */}
                    <h3 style={{ fontSize: 20, fontWeight: 800, color: "var(--et-text)", margin: "0 0 12px" }}>
                      {plan.name}
                    </h3>

                    {/* Hero price */}
                    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                      <span style={{ fontSize: 13, color: "var(--et-text-subtle)", marginRight: 4 }}>低至</span>
                      <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>¥</span>
                      <span style={{ fontSize: 40, fontWeight: 900, color: "var(--et-text)", lineHeight: 1, letterSpacing: -0.5, fontVariantNumeric: "tabular-nums" }}>
                        {activePrice.toLocaleString()}
                      </span>
                      <span style={{ fontSize: 13, color: "var(--et-text-faint)" }}>{isMonthly ? "/月" : "/年"}</span>
                    </div>
                    {isMonthly ? (
                      <p style={{ fontSize: 12, color: PURPLE_LITE, margin: "6px 0 16px", fontVariantNumeric: "tabular-nums" }}>
                        按年付低至 ¥{Math.round(plan.price / 12).toLocaleString()}/月,更划算
                      </p>
                    ) : (
                      <p style={{ fontSize: 12, color: "var(--et-text-faint)", textDecoration: "line-through", margin: "6px 0 16px", fontVariantNumeric: "tabular-nums" }}>
                        原价 ¥{plan.originalPrice.toLocaleString()} /年
                      </p>
                    )}

                    <div style={{ height: 1, background: "var(--et-border)", marginBottom: 16 }} />

                    {/* Benefits */}
                    <ul style={{
                      listStyle: "none", padding: 0, margin: "0 0 22px",
                      display: "flex", flexDirection: "column", gap: 9, flex: 1,
                    }}>
                      {feats.map((f, i) => (
                        <li key={i} style={{
                          display: "flex", alignItems: "flex-start", gap: 10,
                          fontSize: 13, lineHeight: 1.45, color: "var(--et-text-muted)",
                        }}>
                          <span style={{ width: 16, height: 16, marginTop: 1, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, background: "rgba(var(--et-accent-rgb),0.14)", color: PURPLE, fontSize: 10, lineHeight: 1 }}>✓</span>
                          {f}
                        </li>
                      ))}
                    </ul>

                    {/* CTA */}
                    <button
                      onClick={() => buyable && startPayment({
                        packageId: pkg!.packageId,
                        title: `订阅 ${plan.name}${isMonthly ? "(月付)" : ""}`,
                        subtitle: isMonthly
                          ? `¥${activePrice.toLocaleString()} / 月 · ${activeCredits.toLocaleString()} 算力/月`
                          : `¥${plan.price.toLocaleString()} / 年 · ${plan.credits.toLocaleString()} 算力`,
                      })}
                      disabled={!buyable}
                      title={!buyable ? (planLoaded ? "套餐目录暂不可用" : "正在读取套餐…") : ""}
                      className="wallet-cta"
                      style={{
                        padding: 13, borderRadius: 12, fontSize: 14, fontWeight: 700,
                        color: "#fff", fontFamily: FONT,
                        cursor: buyable ? "pointer" : "not-allowed",
                        border: plan.popular ? "none" : "1px solid rgba(var(--et-accent-rgb),0.35)",
                        background: !buyable
                          ? "rgba(var(--et-accent-rgb),0.18)"
                          : plan.popular
                          ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))"
                          : "transparent",
                        boxShadow: plan.popular && buyable ? "0 6px 18px rgba(var(--et-accent-rgb),0.3)" : "none",
                        opacity: buyable ? 1 : 0.6,
                      }}
                    >
                      订阅 {plan.name}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Graceful-empty notice when plan catalog isn't applied yet */}
            {planLoaded && planPkgs.length === 0 && (
              <p style={{ fontSize: 12, color: "var(--et-text-faint)", textAlign: "center", margin: "16px 0 0", lineHeight: 1.6 }}>
                VIP 套餐目录即将开放，敬请期待。当前可先使用「算力包」充值。
              </p>
            )}

            {/* Footer notes */}
            <div style={{
              marginTop: 18, padding: "14px 16px", borderRadius: 12,
              background: BG, border: "1px solid var(--et-border)",
              display: "flex", gap: 24, flexWrap: "wrap",
            }}>
              <span style={{ fontSize: 12, color: "var(--et-text-subtle)" }}>套餐到期后算力封存 3 个月，续费可继续使用</span>
              <span style={{ fontSize: 12, color: "var(--et-text-subtle)" }}>续订或切换会员，权益与剩余算力可叠加</span>
              <span style={{ fontSize: 12, color: "var(--et-text-subtle)" }}>算力为动态计费，「可生成约 N 张图片」等数量均为估算，实际以生成时实时扣费为准</span>
            </div>
          </>
        )}

        {/* ── 算力包 tab ── */}
        {tab === "topup" && (
          <>
            <div style={{
              display: "grid",
              // 套餐数随目录变化（体验包下线后为 2 档）→ 列数跟随数量并居中，避免左对齐留白。
              gridTemplateColumns: `repeat(${Math.min(topupPkgs.length || 1, 3)}, minmax(0, 240px))`,
              justifyContent: "center", gap: 16,
              maxWidth: 720, margin: "0 auto",
            }}
              className="wallet-topup-grid"
            >
              {!topupLoaded && (
                <div style={{ gridColumn: "1 / -1", fontSize: 13, color: "var(--et-text-faint)", textAlign: "center", padding: "24px 0" }}>
                  套餐加载中…
                </div>
              )}
              {topupLoaded && topupPkgs.map((p, i) => {
                const buyable = !!p.packageId;
                // 限购套餐已购买 → 不可再次购买，按钮显示「已购买」。
                const boughtOnce = BUY_ONCE_TITLES.includes(p.title) && purchasedTitles.includes(p.title);
                const canBuy = buyable && !boughtOnce;
                const priceYuan = (p.amountFen / 100) % 1 === 0 ? (p.amountFen / 100).toFixed(0) : (p.amountFen / 100).toFixed(2);
                const perCredit = (p.amountFen / p.credits / 10).toFixed(2);
                const TOPUP_DESC = ["适合体验 AI 生图能力", "适合日常中量使用", "适合高频商业使用"];
                return (
                  <div
                    key={p.packageId || `seed-${i}`}
                    className="wallet-card"
                    style={{
                      position: "relative", borderRadius: 20, padding: "28px 24px",
                      display: "flex", flexDirection: "column",
                      background: "var(--et-surface-2)",
                      border: "1px solid var(--et-border)",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
                    }}
                  >
                    {/* Badge */}
                    <span style={{
                      position: "absolute", top: 16, right: 16,
                      padding: "5px 11px", borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: 0.2,
                      background: "rgba(var(--et-accent-rgb),0.14)", color: PURPLE_LITE,
                    }}>
                      1年有效
                    </span>

                    {/* Audience */}
                    <div style={{ fontSize: 11, color: "var(--et-text-subtle)", letterSpacing: 0.3, marginBottom: 14 }}>
                      {TOPUP_DESC[i] ?? "适合按需充值使用"}
                    </div>

                    {/* Name */}
                    <h3 style={{ fontSize: 20, fontWeight: 800, color: "var(--et-text)", margin: "0 0 12px" }}>
                      {p.title}
                    </h3>

                    {/* Price */}
                    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                      <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>¥</span>
                      <span style={{ fontSize: 40, fontWeight: 900, color: "var(--et-text)", lineHeight: 1, letterSpacing: -0.5, fontVariantNumeric: "tabular-nums" }}>
                        {priceYuan}
                      </span>
                    </div>
                    <p style={{ fontSize: 12, color: "var(--et-text-faint)", margin: "6px 0 16px", fontVariantNumeric: "tabular-nums" }}>
                      约 ¥{perCredit} / 算力
                    </p>

                    <div style={{ height: 1, background: "var(--et-border)", marginBottom: 16 }} />

                    {/* Features */}
                    <ul style={{ listStyle: "none", padding: 0, margin: "0 0 22px", display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                      {[
                        `获得 ${p.credits.toLocaleString()} 算力`,
                        `可生成约 ${Math.floor(p.credits / 10).toLocaleString()} 张图片`,
                        "购买即用，1 年有效",
                      ].map((f) => (
                        <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, lineHeight: 1.45, color: "var(--et-text-muted)" }}>
                          <span style={{ width: 16, height: 16, marginTop: 1, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, background: "rgba(var(--et-accent-rgb),0.14)", color: PURPLE, fontSize: 10, lineHeight: 1 }}>✓</span>{f}
                        </li>
                      ))}
                    </ul>

                    {/* CTA */}
                    <button
                      onClick={() => canBuy && startPayment({ packageId: p.packageId, title: p.title, subtitle: `${p.credits} 算力 · 扫码支付` })}
                      disabled={!canBuy}
                      title={boughtOnce ? "该套餐每位用户仅可购买一次" : !buyable ? "套餐目录暂不可用" : ""}
                      className="wallet-cta"
                      style={{
                        padding: 13, borderRadius: 12, fontSize: 14, fontWeight: 700,
                        color: "#fff", fontFamily: FONT,
                        cursor: canBuy ? "pointer" : "not-allowed",
                        border: "1px solid rgba(var(--et-accent-rgb),0.35)",
                        background: canBuy ? "transparent" : "rgba(var(--et-accent-rgb),0.18)",
                        opacity: canBuy ? 1 : 0.6,
                      }}
                    >
                      {boughtOnce ? "已购买" : `充值 ¥${priceYuan}`}
                    </button>
                  </div>
                );
              })}
            </div>

            {topupFallback && (
              <p style={{ fontSize: 12, color: "var(--et-text-faint)", textAlign: "center", margin: "16px auto 0", maxWidth: 720, lineHeight: 1.6 }}>
                套餐目录暂不可用（需执行 0002 迁移）。当前为示例展示，支付暂不可用。
              </p>
            )}
          </>
        )}

        {/* ── 企业版 tab ── */}
        {tab === "enterprise" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}
              className="wallet-plan-grid"
            >
              {[
                {
                  name: "团队版", badge: "团队专属", price: 2980, monthlyPrice: 299, period: "/年",
                  audience: "适合 5–20 人团队", popular: false, contact: false, credits: 20000, monthlyCredits: 20000,
                  features: ["20,000 算力/月", "API 接入", "专属客服"],
                },
                {
                  name: "旗舰团队", badge: "推荐", price: 12800, monthlyPrice: 1299, period: "/年",
                  audience: "适合 20–100 人团队", popular: true, contact: false, credits: 80000, monthlyCredits: 80000,
                  features: ["80,000 算力/月", "API + Webhook", "SLA 保障", "私有化部署咨询"],
                },
                {
                  name: "定制企业", badge: "灵活定制", price: 29800, monthlyPrice: 2999, period: "/年起",
                  audience: "百人以上 / 品牌定制", popular: false, contact: true, credits: 0, monthlyCredits: 0,
                  features: ["无限算力（按需结算）", "专属模型微调", "驻场培训", "白标授权"],
                },
              ].map((plan) => {
                const isMonthly = billing === "monthly";
                const entPrice = isMonthly ? plan.monthlyPrice : plan.price;
                const entPeriod = isMonthly ? (plan.period.includes("起") ? "/月起" : "/月") : plan.period;
                // 非定制档位走支付宝下单（按 title 匹配 plan 目录;月付匹配「<名>-月」）
                const wantTitle = isMonthly ? `${plan.name}-月` : plan.name;
                const pkg = plan.contact ? undefined : planPkgs.find((p) => p.title === wantTitle);
                const buyable = !plan.contact && !!pkg?.packageId;
                return (
                <div
                  key={plan.name}
                  className="wallet-card"
                  style={{
                    position: "relative", borderRadius: 20, padding: "28px 24px",
                    display: "flex", flexDirection: "column",
                    background: plan.popular
                      ? "linear-gradient(135deg,rgba(var(--et-accent-rgb),0.14),rgba(var(--et-accent-rgb),0.04))"
                      : "var(--et-surface-2)",
                    border: plan.popular
                      ? "1px solid rgba(var(--et-accent-rgb),0.45)"
                      : "1px solid var(--et-border)",
                    boxShadow: plan.popular
                      ? "0 0 0 1px rgba(var(--et-accent-rgb),0.15), 0 16px 44px rgba(var(--et-accent-rgb),0.16)"
                      : "0 1px 3px rgba(0,0,0,0.25)",
                  }}
                >
                  {/* Badge top-right */}
                  <span style={{
                    position: "absolute", top: 16, right: 16,
                    padding: "5px 11px", borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: 0.2,
                    background: plan.popular ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))" : "rgba(var(--et-accent-rgb),0.14)",
                    color: plan.popular ? "#fff" : PURPLE_LITE,
                    boxShadow: plan.popular ? "0 4px 14px rgba(var(--et-accent-rgb),0.32)" : "none",
                  }}>
                    {plan.badge}
                  </span>

                  {/* Audience */}
                  <div style={{ fontSize: 11, color: "var(--et-text-subtle)", letterSpacing: 0.3, marginBottom: 14 }}>
                    {plan.audience}
                  </div>

                  {/* Name */}
                  <h3 style={{ fontSize: 20, fontWeight: 800, color: "var(--et-text)", margin: "0 0 12px" }}>
                    {plan.name}
                  </h3>

                  {/* Price */}
                  <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                    <span style={{ fontSize: 13, color: "var(--et-text-subtle)", marginRight: 4 }}>低至</span>
                    <span style={{ fontSize: 14, color: "var(--et-text-subtle)" }}>¥</span>
                    <span style={{ fontSize: 40, fontWeight: 900, color: "var(--et-text)", lineHeight: 1, letterSpacing: -0.5, fontVariantNumeric: "tabular-nums" }}>
                      {entPrice.toLocaleString()}
                    </span>
                    <span style={{ fontSize: 13, color: "var(--et-text-faint)" }}>{entPeriod}</span>
                  </div>
                  <p style={{ fontSize: 12, color: "var(--et-text-faint)", margin: "6px 0 16px" }}>
                    {plan.contact ? "按需定制" : isMonthly ? "企业月付方案" : "企业年付方案"}
                  </p>

                  <div style={{ height: 1, background: "var(--et-border)", marginBottom: 16 }} />

                  {/* Features */}
                  <ul style={{ listStyle: "none", padding: 0, margin: "0 0 22px", display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                    {plan.features.map((f) => (
                      <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, lineHeight: 1.45, color: "var(--et-text-muted)" }}>
                        <span style={{ width: 16, height: 16, marginTop: 1, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, background: "rgba(var(--et-accent-rgb),0.14)", color: PURPLE, fontSize: 10, lineHeight: 1 }}>✓</span>{f}
                      </li>
                    ))}
                  </ul>

                  {/* CTA */}
                  <button
                    onClick={() => {
                      if (plan.contact) { setContactOpen(true); return; }
                      if (buyable) startPayment({
                        packageId: pkg!.packageId,
                        title: `订阅 ${plan.name}${isMonthly ? "(月付)" : ""}`,
                        subtitle: isMonthly
                          ? `¥${entPrice.toLocaleString()} / 月 · ${plan.monthlyCredits.toLocaleString()} 算力/月`
                          : `¥${plan.price.toLocaleString()} / 年 · ${plan.credits.toLocaleString()} 算力/月`,
                      });
                    }}
                    disabled={!plan.contact && !buyable}
                    title={!plan.contact && !buyable ? (planLoaded ? "套餐目录暂不可用" : "正在读取套餐…") : ""}
                    className="wallet-cta"
                    style={{
                      padding: 13, borderRadius: 12, fontSize: 14, fontWeight: 700,
                      color: "#fff", fontFamily: FONT,
                      cursor: plan.contact || buyable ? "pointer" : "not-allowed",
                      border: plan.popular ? "none" : "1px solid rgba(var(--et-accent-rgb),0.35)",
                      background: !plan.contact && !buyable
                        ? "rgba(var(--et-accent-rgb),0.18)"
                        : plan.popular
                        ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))"
                        : "transparent",
                      boxShadow: plan.popular && (plan.contact || buyable) ? "0 6px 18px rgba(var(--et-accent-rgb),0.3)" : "none",
                      opacity: plan.contact || buyable ? 1 : 0.6,
                    }}
                  >
                    {plan.contact ? "联系咨询" : `订阅 ${plan.name}`}
                  </button>
                </div>
                );
              })}
            </div>
            <p style={{ fontSize: 12, color: "var(--et-text-faint)", textAlign: "center", margin: "16px 0 0" }}>
              企业方案支持按需定制，联系销售获取专属报价
            </p>
          </>
        )}

        {/* ── 企业微信「联系咨询」弹窗 ── */}
        {contactOpen && (
          <div
            onClick={() => setContactOpen(false)}
            style={{
              position: "fixed", inset: 0, zIndex: 1001,
              background: "rgba(5,5,12,0.78)", backdropFilter: "blur(4px)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(340px, 92vw)", background: "var(--et-surface)",
                border: "1px solid var(--et-border)", borderRadius: 20,
                boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
                padding: "30px 26px 26px", position: "relative", textAlign: "center",
              }}
            >
              <button onClick={() => setContactOpen(false)} style={{ position: "absolute", top: 14, right: 16, background: "none", border: "none", color: "var(--et-text-faint)", cursor: "pointer", fontSize: 22, lineHeight: 1 }}>×</button>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: "var(--et-text)", margin: "0 0 18px" }}>联系 AIVO 顾问</h3>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/solutions/qywx.jpg"
                alt="企业微信二维码"
                style={{
                  width: "66%", aspectRatio: "1", objectFit: "cover",
                  borderRadius: 12, display: "block", margin: "0 auto 16px",
                  border: "1px solid var(--et-border)", background: "#fff",
                }}
              />
              <p style={{ fontSize: 13, color: "var(--et-text-muted)", lineHeight: 1.7, margin: 0 }}>
                扫一扫添加 AIVO 企业微信，与我们直接沟通。
              </p>
            </div>
          </div>
        )}

        {/* ── 功能定价 overlay ── */}
        {costsOpen && (
          <div
            onClick={() => setCostsOpen(false)}
            style={{
              position: "fixed", inset: 0, zIndex: 1001,
              background: "rgba(5,5,12,0.78)", backdropFilter: "blur(4px)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(700px, 96vw)", maxHeight: "80vh", overflowY: "auto",
                background: "var(--et-surface)", border: "1px solid var(--et-border)",
                borderRadius: 18, boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
                padding: "26px 24px 28px", position: "relative",
              }}
            >
              <button onClick={() => setCostsOpen(false)} style={{ position: "absolute", top: 14, right: 16, background: "none", border: "none", color: "var(--et-text-faint)", cursor: "pointer", fontSize: 22, lineHeight: 1 }}>×</button>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: "var(--et-text)", margin: "0 0 4px" }}>各功能算力消耗</h3>
              <p style={{ fontSize: 12, color: "var(--et-text-subtle)", margin: "0 0 20px" }}>生成前实时显示「本次消耗 N 算力」· 算力为动态计费，下列数值均为估算</p>

              {/* 图片生成 */}
              <p style={{ fontSize: 11, fontWeight: 700, color: "var(--et-text-subtle)", margin: "0 0 8px", letterSpacing: 0.5, textTransform: "uppercase" }}>图片生成</p>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 20 }}>
                <thead><tr>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "left", borderBottom: "1px solid var(--et-border-strong)" }}>功能</th>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "right", borderBottom: "1px solid var(--et-border-strong)" }}>算力</th>
                </tr></thead>
                <tbody>
                  {[["商品主图 / 场景图", "12 / 张"], ["自底主图", "10 / 张"], ["商品详情图", "12 / 张"], ["重新生成", "12 / 张"]].map(([n, c]) => (
                    <tr key={n}><td style={{ padding: "9px 10px", fontSize: 13, color: "var(--et-text)", borderBottom: "1px solid var(--et-border)" }}>{n}</td><td style={{ padding: "9px 10px", fontSize: 13, fontWeight: 700, color: "var(--et-accent-soft)", textAlign: "right", borderBottom: "1px solid var(--et-border)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{c}</td></tr>
                  ))}
                </tbody>
              </table>

              {/* 视频生成 */}
              <p style={{ fontSize: 11, fontWeight: 700, color: "var(--et-text-subtle)", margin: "0 0 8px", letterSpacing: 0.5, textTransform: "uppercase" }}>视频生成（算力/秒 × 清晰度）</p>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 20 }}>
                <thead><tr>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "left", borderBottom: "1px solid var(--et-border-strong)" }}>清晰度</th>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "right", borderBottom: "1px solid var(--et-border-strong)" }}>算力/秒</th>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "right", borderBottom: "1px solid var(--et-border-strong)" }}>5秒约</th>
                </tr></thead>
                <tbody>
                  {[["480P", 9, 45], ["720P", 20, 100], ["1080P", 45, 225], ["2K", 80, 400], ["4K", 180, 900]].map(([r, s, f]) => (
                    <tr key={r}><td style={{ padding: "9px 10px", fontSize: 13, fontWeight: 700, color: "var(--et-text)", borderBottom: "1px solid var(--et-border)" }}>{r}</td><td style={{ padding: "9px 10px", fontSize: 13, fontWeight: 700, color: "var(--et-accent-soft)", textAlign: "right", borderBottom: "1px solid var(--et-border)", fontVariantNumeric: "tabular-nums" }}>{s}</td><td style={{ padding: "9px 10px", fontSize: 13, color: "var(--et-text-subtle)", textAlign: "right", borderBottom: "1px solid var(--et-border)", fontVariantNumeric: "tabular-nums" }}>{f}</td></tr>
                  ))}
                </tbody>
              </table>

              {/* 数字人 / AI工具 */}
              <p style={{ fontSize: 11, fontWeight: 700, color: "var(--et-text-subtle)", margin: "0 0 8px", letterSpacing: 0.5, textTransform: "uppercase" }}>数字人 / AI工具</p>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 20 }}>
                <thead><tr>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "left", borderBottom: "1px solid var(--et-border-strong)" }}>功能</th>
                  <th style={{ padding: "7px 10px", fontSize: 11, color: "var(--et-text-subtle)", fontWeight: 600, textAlign: "right", borderBottom: "1px solid var(--et-border-strong)" }}>算力</th>
                </tr></thead>
                <tbody>
                  {[["数字人口播", "330 / 分钟"], ["声音克隆（建库）", "+200 / 次"], ["AI抠图", "5"], ["图片翻译", "待定"], ["视频剪辑", "待定"], ["AI帮写", "2（每日10次免费）"], ["无损放大 / 局部重绘 / 扩图等", "10"], ["场景替换 / 商品替换", "10–20"], ["字幕擦除", "6 / 秒"], ["裁剪", "免费"]].map(([n, c]) => (
                    <tr key={n}><td style={{ padding: "9px 10px", fontSize: 13, color: "var(--et-text)", borderBottom: "1px solid var(--et-border)" }}>{n}</td><td style={{ padding: "9px 10px", fontSize: 13, fontWeight: 700, color: c === "免费" ? "#4ade80" : "var(--et-accent-soft)", textAlign: "right", borderBottom: "1px solid var(--et-border)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{c}</td></tr>
                  ))}
                </tbody>
              </table>

              {/* 规则 */}
              <div style={{ borderRadius: 12, background: "var(--et-surface-2)", border: "1px solid var(--et-border)", padding: "16px 18px" }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: "var(--et-text-subtle)", margin: "0 0 10px", letterSpacing: 0.5 }}>规则说明</p>
                {["基准：¥1 = 10 算力", "充值越多 / 会员越高，实际单价越低", "算力包自购买起 1 年有效，到期清零", "数字人按标准算力计费，不参与会员折扣", "以上价格及算力消耗仅供参考，具体服务与计费以实际生成时系统提示为准；平台保留在法律允许范围内调整的权利。"].map((r) => (
                  <p key={r} style={{ fontSize: 12, color: "var(--et-text)", margin: "0 0 4px", display: "flex", gap: 8 }}>
                    <span style={{ color: "var(--et-text-subtle)", flexShrink: 0 }}>·</span>{r}
                  </p>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Shared payment sub-view (overlays panel body) ── */}
        {payOpen && (
          <div
            onClick={closePay}
            style={{
              position: "fixed", inset: 0, zIndex: 1001,
              background: "rgba(5,5,12,0.78)", backdropFilter: "blur(4px)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(420px, 92vw)", background: CARD,
                border: "1px solid var(--et-border)", borderRadius: 18,
                boxShadow: "0 24px 60px rgba(0,0,0,0.55)", padding: "26px 24px 28px",
                position: "relative", textAlign: "center",
              }}
            >
              <button
                onClick={closePay}
                aria-label="关闭"
                style={{
                  position: "absolute", top: 14, right: 16, background: "none", border: "none",
                  color: "var(--et-text-faint)", cursor: "pointer", fontSize: 22, lineHeight: 1,
                }}
              >
                ×
              </button>

              <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--et-text)", margin: "0 0 4px" }}>{payTitle}</h3>
              <p style={{ fontSize: 12, color: "var(--et-text-subtle)", margin: "0 0 16px" }}>{paySubtitle}</p>

              {/* 支付渠道切换（切换即用新渠道重新下单）*/}
              {(phase === "creating" || phase === "polling") && (
                <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 18 }}>
                  {([["alipay", "支付宝"], ["wechat", "微信支付"]] as const).map(([m, label]) => {
                    const active = payMethod === m;
                    return (
                      <button
                        key={m}
                        onClick={() => switchPayMethod(m)}
                        style={{
                          padding: "7px 18px", borderRadius: 10, cursor: "pointer", fontSize: 13, fontWeight: 600,
                          color: active ? "#fff" : "var(--et-text-subtle)",
                          border: `1px solid ${active ? PURPLE : "var(--et-border-strong)"}`,
                          background: active ? "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.28), rgba(var(--et-accent-rgb),0.12))" : "transparent",
                          transition: "border-color 0.2s, background 0.2s, color 0.2s",
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {phase === "creating" && (
                <div style={{ padding: "38px 0", color: "var(--et-text-subtle)", fontSize: 14 }}>
                  正在生成{payMethod === "wechat" ? "微信" : "支付宝"}二维码…
                </div>
              )}

              {phase === "polling" && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
                  <div style={{ background: "#fff", padding: 12, borderRadius: 14 }}>
                    {qrDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={qrDataUrl} alt={payMethod === "wechat" ? "微信收款码" : "支付宝收款码"} width={220} height={220} style={{ display: "block" }} />
                    ) : (
                      <div style={{ width: 220, height: 220 }} />
                    )}
                  </div>
                  <div>
                    <p style={{ fontSize: 14, color: "var(--et-text)", fontWeight: 600, margin: "0 0 4px" }}>请用{payMethod === "wechat" ? "微信" : "支付宝"}扫码支付</p>
                    <p style={{ fontSize: 12, color: "var(--et-text-subtle)", margin: 0 }}>扫码后将自动到账，请勿关闭本窗口</p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: PURPLE, fontSize: 12 }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: PURPLE, animation: "pixelPulse 1.2s ease-in-out infinite" }} />
                    等待支付中…
                  </div>
                </div>
              )}

              {phase === "paid" && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "18px 0" }}>
                  <div style={{
                    width: 56, height: 56, borderRadius: "50%",
                    background: "rgba(var(--et-accent-rgb),0.15)", border: `2px solid ${PURPLE}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={PURPLE} strokeWidth="3">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <p style={{ fontSize: 17, fontWeight: 700, color: "var(--et-text)", margin: 0 }}>支付成功</p>
                  {paidBalance !== null && (
                    <p style={{ fontSize: 13, color: "var(--et-text-muted)", margin: 0 }}>
                      当前算力余额：<span style={{ color: PURPLE, fontWeight: 700 }}>{paidBalance.toLocaleString()}</span>
                    </p>
                  )}
                </div>
              )}

              {(phase === "expired" || phase === "error") && (
                <div style={{ padding: "18px 0 0" }}>
                  <p style={{ fontSize: 15, color: "var(--et-text)", fontWeight: 700, margin: "0 0 8px" }}>
                    {phase === "expired" ? "二维码已过期" : "支付未完成"}
                  </p>
                  <p style={{ fontSize: 12, color: phase === "error" ? "#ff6b6b" : "var(--et-text-subtle)", margin: "0 0 18px", lineHeight: 1.6 }}>
                    {errMsg || "请重新发起支付"}
                  </p>
                  <button
                    onClick={retryPay}
                    style={{
                      width: "100%", padding: 13, borderRadius: 12, border: "none",
                      background: PURPLE, color: "#fff", fontSize: 15, fontWeight: 700,
                      cursor: "pointer", fontFamily: FONT,
                    }}
                  >
                    重新生成二维码
                  </button>
                </div>
              )}
              {/* 支付方式选择已在顶部 支付宝/微信 切换，此处不再重复 */}
            </div>
          </div>
        )}
      </div>

      {/* 响应式网格 */}
      <style>{`
        @media (max-width: 860px) {
          .wallet-plan-grid { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)) !important; }
          .wallet-topup-grid { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)) !important; }
        }
        /* 卡片选中态：桌面悬停 / 手机点按时，整张卡变成中间「最受欢迎」那种淡紫发光 */
        .wallet-card { transition: background .2s ease, border-color .2s ease, box-shadow .2s ease, transform .2s ease; }
        .wallet-card:hover, .wallet-card:active {
          background: linear-gradient(135deg, rgba(var(--et-accent-rgb),0.14), rgba(var(--et-accent-rgb),0.04)) !important;
          border-color: rgba(var(--et-accent-rgb),0.45) !important;
          box-shadow: 0 10px 34px rgba(var(--et-accent-rgb),0.22), 0 0 0 1px rgba(var(--et-accent-rgb),0.18) !important;
          transform: translateY(-2px);
        }
        /* 卡片点亮时，内部可点 CTA 一起填充渐变（禁用态不亮，避免误导） */
        .wallet-cta { transition: background .18s ease, box-shadow .18s ease, border-color .18s ease, transform .12s ease; -webkit-tap-highlight-color: transparent; }
        .wallet-cta:not(:disabled) { cursor: pointer; }
        .wallet-cta:not(:disabled):hover,
        .wallet-cta:not(:disabled):active,
        .wallet-card:hover .wallet-cta:not(:disabled),
        .wallet-card:active .wallet-cta:not(:disabled) {
          background: linear-gradient(135deg, var(--et-accent), var(--et-accent-soft)) !important;
          border-color: transparent !important;
          color: #fff !important;
          box-shadow: 0 6px 18px rgba(var(--et-accent-rgb),0.3) !important;
        }
        .wallet-cta:not(:disabled):active { transform: scale(0.98); }
      `}</style>
    </div>
  );
}
