"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

const PURPLE = "var(--et-accent)";
const BG = "var(--et-bg)";
const FONT = "'Noto Sans SC', sans-serif";

const PLANS = [
  {
    id: "basic",
    name: "基础版",
    nameEn: "Basic",
    badge: "7.9折",
    badgeEn: "21% Off",
    price: 1980,
    credits: 25000,
    originalPrice: 2500,
    accentColor: "var(--et-accent-soft)",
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
    credits: 65500,
    originalPrice: 6550,
    accentColor: "var(--et-accent)",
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
    credits: 144600,
    originalPrice: 14460,
    accentColor: "var(--et-accent)",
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

interface PkgView {
  packageId: string;
  title: string;
  amountFen: number;
  credits: number;
}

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
const MAX_POLL_MS = 5 * 60 * 1000;

function PaymentModal({
  plan,
  pkg,
  packagesLoaded,
  onClose,
}: {
  plan: typeof PLANS[0];
  pkg?: PkgView;
  packagesLoaded: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();
  const [phase, setPhase] = useState<Phase>("pick");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [paidBalance, setPaidBalance] = useState<number | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollStart = useRef(0);
  const orderIdRef = useRef("");

  const clearPoll = useCallback(() => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  const close = useCallback(() => {
    clearPoll();
    onClose();
  }, [clearPoll, onClose]);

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
        if (orderIdRef.current !== orderId) return;
        if (data.status === "paid") {
          clearPoll();
          setPaidBalance(typeof data.balance === "number" ? data.balance : null);
          setPhase("paid");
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
        if (orderIdRef.current === orderId) pollTimer.current = setTimeout(poll, POLL_MS);
      });
  }, [clearPoll]);

  const startPayment = useCallback(async () => {
    if (!pkg?.packageId) {
      if (packagesLoaded) {
        setErrMsg("套餐目录暂不可用，请确认已执行 0002_alipay_credits.sql 迁移。");
        setPhase("error");
      }
      return;
    }
    setPhase("creating");
    setErrMsg("");
    setQrDataUrl("");
    try {
      const res = await fetch("/api/payment/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId: pkg.packageId }),
      });
      const data: CreateResp = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.orderId || !data.qrContent) {
        setErrMsg(data.error ? `下单失败：${data.error}` : "下单失败，请重试");
        setPhase("error");
        return;
      }
      const url = await QRCode.toDataURL(data.qrContent, {
        margin: 1,
        width: 320,
        color: { dark: BG, light: "#ffffff" },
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
  }, [pkg, packagesLoaded, clearPoll, poll]);

  useEffect(() => () => clearPoll(), [clearPoll]);

  useEffect(() => {
    if (phase !== "paid") return;
    const timer = setTimeout(close, 1800);
    return () => clearTimeout(timer);
  }, [phase, close]);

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
        fontFamily: FONT,
      }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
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
          boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
        }}
      >
        <button
          onClick={close}
          style={{ position: "absolute", top: 16, right: 20, background: "none", border: "none", color: tokens.textAlpha(0.4), cursor: "pointer", fontSize: 22 }}
        >
          ×
        </button>

        <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 6px" }}>{t(plan.name, plan.nameEn)}</h3>
        <p style={{ color: "rgba(var(--et-ink-rgb),0.5)", fontSize: 13, lineHeight: 1.6, margin: "0 0 20px" }}>
          ¥{plan.price.toLocaleString()} / 年 · {plan.credits.toLocaleString()} 算力
        </p>

        {phase === "pick" && (
          <div style={{ padding: "8px 0 0" }}>
            <div
              style={{
                borderRadius: 12,
                background: BG,
                border: "1px solid rgba(var(--et-ink-rgb),0.08)",
                padding: "14px 16px",
                marginBottom: 16,
                textAlign: "left",
              }}
            >
              <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.45)", margin: "0 0 5px" }}>到账算力</p>
              <p style={{ fontSize: 20, color: "#fff", fontWeight: 800, margin: 0 }}>
                {(pkg?.credits ?? plan.credits).toLocaleString()} 算力
              </p>
            </div>
            {!packagesLoaded && (
              <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.45)", margin: "0 0 14px" }}>正在读取套餐目录…</p>
            )}
            {packagesLoaded && !pkg?.packageId && (
              <p style={{ fontSize: 12, color: "#ff6b6b", margin: "0 0 14px", lineHeight: 1.6 }}>
                套餐目录暂不可用，请确认已执行 0002_alipay_credits.sql 迁移。
              </p>
            )}
            <button
              onClick={startPayment}
              disabled={!pkg?.packageId}
              style={{
                width: "100%",
                padding: "13px",
                borderRadius: 12,
                border: "none",
                background: pkg?.packageId ? PURPLE : "rgba(var(--et-accent-rgb),0.35)",
                color: "#fff",
                fontSize: 15,
                fontWeight: 700,
                cursor: pkg?.packageId ? "pointer" : "not-allowed",
                fontFamily: FONT,
              }}
            >
              立即支付 ¥{((pkg?.amountFen ?? plan.price * 100) / 100).toLocaleString()}
            </button>
          </div>
        )}

        {phase === "creating" && (
          <div style={{ padding: "38px 0", color: "rgba(var(--et-ink-rgb),0.55)", fontSize: 14 }}>正在生成支付宝二维码…</div>
        )}

        {phase === "polling" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
            <div style={{ background: "#fff", padding: 12, borderRadius: 14 }}>
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrDataUrl} alt="支付宝收款码" width={220} height={220} style={{ display: "block" }} />
              ) : (
                <div style={{ width: 220, height: 220 }} />
              )}
            </div>
            <div>
              <p style={{ fontSize: 14, color: "#fff", fontWeight: 700, margin: "0 0 4px" }}>请用支付宝扫码支付</p>
              <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.45)", margin: 0 }}>
                支付成功后将自动到账
              </p>
            </div>
          </div>
        )}

        {phase === "paid" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "18px 0" }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background: "rgba(var(--et-accent-rgb),0.15)",
                border: `2px solid ${PURPLE}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={PURPLE} strokeWidth="3">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <p style={{ fontSize: 17, fontWeight: 700, color: "#fff", margin: 0 }}>支付成功</p>
            {paidBalance !== null && (
              <p style={{ fontSize: 13, color: "rgba(var(--et-ink-rgb),0.6)", margin: 0 }}>
                当前算力余额：<span style={{ color: PURPLE, fontWeight: 700 }}>{paidBalance.toLocaleString()}</span>
              </p>
            )}
          </div>
        )}

        {(phase === "expired" || phase === "error") && (
          <div style={{ padding: "18px 0 0" }}>
            <p style={{ fontSize: 15, color: "#fff", fontWeight: 700, margin: "0 0 8px" }}>
              {phase === "expired" ? "二维码已过期" : "支付未完成"}
            </p>
            <p style={{ fontSize: 12, color: phase === "error" ? "#ff6b6b" : "rgba(var(--et-ink-rgb),0.45)", margin: "0 0 18px", lineHeight: 1.6 }}>
              {errMsg || "请重新发起支付"}
            </p>
            <button
              onClick={startPayment}
              disabled={!pkg?.packageId}
              style={{
                width: "100%",
                padding: "13px",
                borderRadius: 12,
                border: "none",
                background: pkg?.packageId ? PURPLE : "rgba(var(--et-accent-rgb),0.35)",
                color: "#fff",
                fontSize: 15,
                fontWeight: 700,
                cursor: pkg?.packageId ? "pointer" : "not-allowed",
                fontFamily: FONT,
              }}
            >
              重新生成二维码
            </button>
          </div>
        )}

        <div style={{ marginTop: 18, padding: "11px 14px", borderRadius: 12, background: BG, border: `1px solid ${PURPLE}`, display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 18, height: 18, borderRadius: 4, background: "#1677FF", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700 }}>支</span>
          <span style={{ fontSize: 13, color: "#fff", fontWeight: 600, flex: 1, textAlign: "left" }}>支付宝</span>
          <span style={{ fontSize: 11, color: PURPLE }}>已选</span>
        </div>
      </div>
    </div>
  );
}

export default function PricingInner() {
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [packages, setPackages] = useState<PkgView[]>([]);
  const [packagesLoaded, setPackagesLoaded] = useState(false);
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isMobile = useIsMobile();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payment/packages?type=plan")
      .then((r) => r.json())
      .then((data: { packages?: PkgView[] }) => {
        if (cancelled) return;
        setPackages(Array.isArray(data?.packages) ? data.packages : []);
        setPackagesLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setPackages([]);
        setPackagesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div style={{ padding: isMobile ? "28px 16px" : "40px 32px", fontFamily: FONT, color: tokens.text, minHeight: "100vh" }}>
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
                  ? "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.12), rgba(var(--et-accent-rgb),0.04))"
                  : tokens.textAlpha(0.02),
                border: `1px solid ${plan.popular ? "rgba(var(--et-accent-rgb),0.45)" : tokens.borderAlpha(0.08)}`,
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
                  border: plan.popular ? "none" : "1px solid rgba(var(--et-accent-rgb),0.35)",
                  background: plan.popular ? "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))" : "transparent",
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
        (() => {
          const plan = PLANS.find(p => p.id === selectedPlan)!;
          const pkg = packages.find((p) => p.title === plan.name);
          return (
            <PaymentModal
              plan={plan}
              pkg={pkg}
              packagesLoaded={packagesLoaded}
              onClose={() => setSelectedPlan(null)}
            />
          );
        })()
      )}
    </div>
  );
}
