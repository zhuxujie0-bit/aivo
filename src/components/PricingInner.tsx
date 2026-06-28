"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

const PURPLE = "var(--et-accent)";
const BG = "var(--et-bg)";
const FONT = "'Noto Sans SC', sans-serif";

// ---- Personal plans (月付 / 年付) --------------------------------

const PERSONAL_PLANS = [
  {
    id: "standard",
    name: "标准版",
    nameEn: "Standard",
    priceMonthly: 99,
    priceYearly: 829,
    creditsMonthly: 1300,
    popular: false,
    summary: ["100张图 / 65秒视频 / 月", "~100 images / 65s video / mo"],
    features: [
      ["每月 1,300 算力", "1,300 credits / mo"],
      ["GPT Image 2 图片生成", "GPT Image 2 image generation"],
      ["同时进行 2 个任务", "2 concurrent tasks"],
      ["基础AI工具（抠图/帮写）", "Basic AI tools"],
      ["连续订阅算力可叠加", "Credits stack with continuous sub"],
    ],
  },
  {
    id: "pro",
    name: "专业版",
    nameEn: "Pro",
    priceMonthly: 299,
    priceYearly: 2499,
    creditsMonthly: 4500,
    popular: true,
    summary: ["375张图 / 225秒视频 / 月", "~375 images / 225s video / mo"],
    features: [
      ["每月 4,500 算力", "4,500 credits / mo"],
      ["GPT Image 2 + AIVO Video 2.0 Pro", "GPT Image 2 + AIVO Video 2.0 Pro"],
      ["同时进行 5 个任务", "5 concurrent tasks"],
      ["全部AI工具", "All AI tools"],
      ["连续订阅算力可叠加", "Credits stack with continuous sub"],
    ],
  },
  {
    id: "flagship",
    name: "旗舰版",
    nameEn: "Flagship",
    priceMonthly: 599,
    priceYearly: 4999,
    creditsMonthly: 9500,
    popular: false,
    summary: ["790张图 / 475秒视频 / 月", "~790 images / 475s video / mo"],
    features: [
      ["每月 9,500 算力", "9,500 credits / mo"],
      ["全模型支持 + 优先队列", "All models + priority queue"],
      ["同时进行 10 个任务", "10 concurrent tasks"],
      ["全部AI工具", "All AI tools"],
      ["连续订阅算力可叠加", "Credits stack with continuous sub"],
    ],
  },
];

// ---- Enterprise plans --------------------------------------------

const ENTERPRISE_PLANS = [
  {
    id: "team",
    name: "团队版",
    nameEn: "Team",
    price: 4980,
    credits: 72000,
    seats: 20,
    popular: false,
    desc: ["团队协作·共享算力池", "Team collab · shared credit pool"],
    features: [
      ["72,000 算力全年", "72,000 credits / year"],
      ["20 团队席位", "20 team seats"],
      ["共享算力池", "Shared credit pool"],
      ["GPT Image 2 + 视频生成", "GPT Image 2 + video generation"],
    ],
  },
  {
    id: "flagship-team",
    name: "旗舰团队",
    nameEn: "Flagship Team",
    price: 12800,
    credits: 200000,
    seats: 50,
    popular: true,
    desc: ["优先并发·专属模型训练", "Priority concurrency · custom model"],
    features: [
      ["200,000 算力全年", "200,000 credits / year"],
      ["50 团队席位", "50 team seats"],
      ["优先并发队列", "Priority concurrency queue"],
      ["专属模型训练", "Custom model training"],
    ],
  },
  {
    id: "enterprise-custom",
    name: "定制企业",
    nameEn: "Enterprise",
    price: 29800,
    credits: 0,
    seats: 100,
    popular: false,
    custom: true,
    desc: ["私有部署·专属客服·对公发票", "Private deploy · support · invoice"],
    features: [
      ["定制算力方案", "Custom credit plan"],
      ["100+ 席位", "100+ seats"],
      ["私有部署", "Private deployment"],
      ["专属客服·对公发票", "Dedicated support · B2B invoice"],
    ],
  },
];

// ---- Credit packs ------------------------------------------------

const CREDIT_PACKS = [
  { price: 30, base: 300, bonus: 0 },
  { price: 68, base: 600, bonus: 80 },
  { price: 98, base: 870, bonus: 110 },
  { price: 168, base: 1490, bonus: 190 },
];

// ---- Feature cost tables -----------------------------------------

const IMG_COSTS = [
  ["商品主图 / 场景图", "Product image / scene", "12 / 张", "12 / img"],
  ["自底主图", "BG removal image", "10 / 张", "10 / img"],
  ["商品详情图（国内一套8张）", "Detail page CN (8 imgs)", "12 / 张 = 96 / 套", "12/img = 96/set"],
  ["重新生成", "Regenerate", "12 / 张", "12 / img"],
];

const VIDEO_COSTS = [
  { res: "480P", perSec: 9, per5s: 45 },
  { res: "720P", perSec: 20, per5s: 100 },
  { res: "1080P", perSec: 45, per5s: 225 },
  { res: "2K", perSec: 80, per5s: 400 },
  { res: "4K", perSec: 180, per5s: 900 },
];

const OTHER_COSTS = [
  ["数字人口播", "Avatar video", "330 / 分钟", "330 / min"],
  ["声音克隆（建库）", "Voice cloning", "+200 / 次", "+200 / build"],
  ["AI抠图 / 图片翻译", "BG removal / img translation", "5", "5"],
  ["AI帮写", "AI copywriting", "2（每日10次免费）", "2 (10 free/day)"],
  ["无损放大 / 图层分离 / 局部重绘 / 扩图 / 改色 / 文字消除", "Upscale / layer / inpaint / expand / recolor / text removal", "10", "10"],
  ["场景替换 / 商品替换", "Scene / product replace", "10–20", "10–20"],
  ["字幕擦除", "Subtitle removal", "6 / 秒", "6 / sec"],
  ["裁剪", "Crop", "免费", "Free"],
];

// ---- Types -------------------------------------------------------

interface PayableItem {
  id: string;
  name: string;
  nameEn: string;
  price: number;
  credits: number;
  label: string;
  labelEn: string;
}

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

// ---- PaymentModal ------------------------------------------------

function PaymentModal({
  item,
  pkg,
  packagesLoaded,
  onClose,
}: {
  item: PayableItem;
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
        setErrMsg("套餐目录暂不可用，请确认已执行支付配置迁移。");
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

        <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 6px" }}>{t(item.name, item.nameEn)}</h3>
        <p style={{ color: "rgba(var(--et-ink-rgb),0.5)", fontSize: 13, lineHeight: 1.6, margin: "0 0 20px" }}>
          {t(item.label, item.labelEn)}
          {item.credits > 0 && ` · ${item.credits.toLocaleString()} 算力`}
        </p>

        {phase === "pick" && (
          <div style={{ padding: "8px 0 0" }}>
            {item.credits > 0 && (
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
                  {(pkg?.credits ?? item.credits).toLocaleString()} 算力
                </p>
              </div>
            )}
            {!packagesLoaded && (
              <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.45)", margin: "0 0 14px" }}>正在读取套餐目录…</p>
            )}
            {packagesLoaded && !pkg?.packageId && (
              <p style={{ fontSize: 12, color: "#ff6b6b", margin: "0 0 14px", lineHeight: 1.6 }}>
                套餐目录暂不可用，请联系客服或稍后重试。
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
              立即支付 ¥{((pkg?.amountFen ?? item.price * 100) / 100).toLocaleString()}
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
              <p style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.45)", margin: 0 }}>支付成功后将自动到账</p>
            </div>
          </div>
        )}

        {phase === "paid" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "18px 0" }}>
            <div
              style={{
                width: 56, height: 56, borderRadius: "50%",
                background: "rgba(var(--et-accent-rgb),0.15)",
                border: `2px solid ${PURPLE}`,
                display: "flex", alignItems: "center", justifyContent: "center",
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
                width: "100%", padding: "13px", borderRadius: 12, border: "none",
                background: pkg?.packageId ? PURPLE : "rgba(var(--et-accent-rgb),0.35)",
                color: "#fff", fontSize: 15, fontWeight: 700,
                cursor: pkg?.packageId ? "pointer" : "not-allowed", fontFamily: FONT,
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

// ---- Section heading helper --------------------------------------

function SectionHeading({ title, titleEn, sub, subEn, t }: { title: string; titleEn: string; sub?: string; subEn?: string; t: (zh: string, en: string) => string }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <h2 style={{ fontSize: 22, fontWeight: 900, margin: "0 0 6px" }}>{t(title, titleEn)}</h2>
      {sub && <p style={{ fontSize: 13, color: "rgba(var(--et-ink-rgb),0.45)", margin: 0 }}>{t(sub, subEn ?? sub)}</p>}
    </div>
  );
}

// ---- Main component ----------------------------------------------

export default function PricingInner() {
  const [selectedItem, setSelectedItem] = useState<PayableItem | null>(null);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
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
    return () => { cancelled = true; };
  }, []);

  const openPlan = (name: string, nameEn: string, price: number, credits: number, label: string, labelEn: string) => {
    setSelectedItem({ id: name, name, nameEn, price, credits, label, labelEn });
  };

  const divider = <div style={{ height: 1, background: "rgba(var(--et-ink-rgb),0.06)", margin: "48px 0" }} />;

  return (
    <div style={{ padding: isMobile ? "28px 16px" : "40px 32px", fontFamily: FONT, color: tokens.text, minHeight: "100vh" }}>
      <div style={{ maxWidth: 1080, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ marginBottom: isMobile ? 36 : 52 }}>
          <Link href="/agent/inspiration" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: tokens.textAlpha(0.4), textDecoration: "none", marginBottom: 20 }}>
            {t("← 返回平台", "← Back to Platform")}
          </Link>
          <h1 style={{ fontSize: isMobile ? 26 : 34, fontWeight: 900, margin: "0 0 8px" }}>{t("版本定价", "Plans & Pricing")}</h1>
          <p style={{ fontSize: 14, color: tokens.textAlpha(0.45), margin: 0 }}>
            {t("灵活的订阅套餐·算力包·企业方案，满足不同规模需求", "Flexible subscriptions, credit packs, and enterprise plans for every scale")}
          </p>
        </div>

        {/* ── 个人套餐 ── */}
        <SectionHeading title="个人套餐" titleEn="Personal Plans" sub="月付·年付立省约30%" subEn="Monthly or annual — save ~30% with annual" t={t} />

        {/* Billing toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: 28, background: "rgba(var(--et-ink-rgb),0.05)", borderRadius: 10, padding: 4, width: "fit-content" }}>
          {(["monthly", "yearly"] as const).map(cycle => (
            <button
              key={cycle}
              onClick={() => setBillingCycle(cycle)}
              style={{
                padding: "7px 20px",
                borderRadius: 8,
                border: "none",
                background: billingCycle === cycle ? PURPLE : "transparent",
                color: billingCycle === cycle ? "#fff" : tokens.textAlpha(0.5),
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: FONT,
                transition: "all 0.15s",
              }}
            >
              {cycle === "monthly" ? t("月付", "Monthly") : t("年付", "Annual")}
              {cycle === "yearly" && <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.85 }}>{t("省30%", "Save 30%")}</span>}
            </button>
          ))}
        </div>

        {/* Personal plan cards */}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: isMobile ? 14 : 20, marginBottom: 12 }}>
          {PERSONAL_PLANS.map(plan => {
            const price = billingCycle === "monthly" ? plan.priceMonthly : plan.priceYearly;
            const perMoLabel = billingCycle === "yearly"
              ? `¥${Math.round(plan.priceYearly / 12)}/月`
              : "";
            return (
              <div
                key={plan.id}
                style={{
                  background: plan.popular
                    ? "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.12), rgba(var(--et-accent-rgb),0.04))"
                    : "rgba(var(--et-ink-rgb),0.02)",
                  border: `1px solid ${plan.popular ? "rgba(var(--et-accent-rgb),0.45)" : tokens.borderAlpha(0.08)}`,
                  borderRadius: 18,
                  padding: isMobile ? "26px 22px" : "28px 24px",
                  display: "flex",
                  flexDirection: "column",
                  position: "relative",
                }}
              >
                {plan.popular && (
                  <span
                    style={{
                      position: "absolute", top: -12, left: "50%", transform: "translateX(-50%)",
                      background: PURPLE, color: "#fff", fontSize: 11, fontWeight: 700,
                      borderRadius: 20, padding: "3px 12px", whiteSpace: "nowrap",
                    }}
                  >
                    {t("⭐ 最受欢迎", "⭐ Most Popular")}
                  </span>
                )}

                <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 4px" }}>{t(plan.name, plan.nameEn)}</h3>
                <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), margin: "0 0 14px" }}>{t(plan.summary[0], plan.summary[1])}</p>

                <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginBottom: 2 }}>
                  <span style={{ fontSize: 13, color: tokens.textAlpha(0.5) }}>¥</span>
                  <span style={{ fontSize: 38, fontWeight: 900, lineHeight: 1 }}>{price.toLocaleString()}</span>
                  <span style={{ fontSize: 13, color: tokens.textAlpha(0.4) }}>
                    {billingCycle === "monthly" ? t("/月", "/mo") : t("/年", "/yr")}
                  </span>
                </div>
                {perMoLabel && (
                  <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), margin: "0 0 4px" }}>约 {perMoLabel}</p>
                )}
                <p style={{ fontSize: 12, color: PURPLE, fontWeight: 700, margin: "0 0 16px" }}>
                  {plan.creditsMonthly.toLocaleString()} {t("算力/月", "credits/mo")}
                </p>

                <div style={{ height: 1, background: tokens.borderAlpha(0.06), margin: "0 0 16px" }} />

                <ul style={{ listStyle: "none", padding: 0, margin: "0 0 24px", display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                  {plan.features.map((f, i) => (
                    <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 13, color: tokens.textAlpha(0.65) }}>
                      <span style={{ color: plan.popular ? PURPLE : "rgba(var(--et-ink-rgb),0.4)", flexShrink: 0 }}>✓</span>
                      {t(f[0], f[1])}
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() =>
                    openPlan(
                      plan.name, plan.nameEn, price, plan.creditsMonthly,
                      `¥${price.toLocaleString()}/${billingCycle === "monthly" ? "月" : "年"}`,
                      `¥${price.toLocaleString()}/${billingCycle === "monthly" ? "mo" : "yr"}`,
                    )
                  }
                  style={{
                    width: "100%", padding: "13px", borderRadius: 10,
                    boxSizing: "border-box",
                    border: plan.popular ? "none" : "1px solid rgba(var(--et-accent-rgb),0.35)",
                    background: plan.popular ? "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))" : "transparent",
                    color: plan.popular ? "#fff" : tokens.text,
                    fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: FONT,
                  }}
                >
                  {t("订阅", "Subscribe to")} {t(plan.name, plan.nameEn)}
                </button>
              </div>
            );
          })}
        </div>

        {divider}

        {/* ── 企业套餐 ── */}
        <SectionHeading title="企业套餐" titleEn="Enterprise Plans" sub="年付 · 多席位 · 团队协作" subEn="Annual · multi-seat · team collaboration" t={t} />

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: isMobile ? 14 : 20 }}>
          {ENTERPRISE_PLANS.map(plan => (
            <div
              key={plan.id}
              style={{
                background: plan.popular
                  ? "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.12), rgba(var(--et-accent-rgb),0.04))"
                  : "rgba(var(--et-ink-rgb),0.02)",
                border: `1px solid ${plan.popular ? "rgba(var(--et-accent-rgb),0.45)" : tokens.borderAlpha(0.08)}`,
                borderRadius: 18,
                padding: isMobile ? "26px 22px" : "28px 24px",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {plan.popular && (
                <span style={{ display: "inline-block", background: PURPLE, color: "#fff", fontSize: 11, fontWeight: 700, borderRadius: 6, padding: "3px 10px", marginBottom: 12, alignSelf: "flex-start" }}>
                  {t("推荐", "Recommended")}
                </span>
              )}

              <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 4px" }}>{t(plan.name, plan.nameEn)}</h3>
              <p style={{ fontSize: 12, color: tokens.textAlpha(0.4), margin: "0 0 14px" }}>{t(plan.desc[0], plan.desc[1])}</p>

              <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginBottom: 4 }}>
                <span style={{ fontSize: 13, color: tokens.textAlpha(0.5) }}>¥</span>
                <span style={{ fontSize: 38, fontWeight: 900, lineHeight: 1 }}>
                  {"custom" in plan && plan.custom ? "29,800" : plan.price.toLocaleString()}
                </span>
                {("custom" in plan && plan.custom) && <span style={{ fontSize: 14, color: tokens.textAlpha(0.4) }}>{t("起", "+")}</span>}
                <span style={{ fontSize: 13, color: tokens.textAlpha(0.4) }}>{t("/年", "/yr")}</span>
              </div>
              <p style={{ fontSize: 12, color: PURPLE, fontWeight: 700, margin: "0 0 16px" }}>
                {plan.credits > 0 ? `${plan.credits.toLocaleString()} ${t("算力/年", "credits/yr")}` : t("定制算力", "Custom credits")}
                {" · "}{plan.seats}{t("+ 席位", "+ seats")}
              </p>

              <div style={{ height: 1, background: tokens.borderAlpha(0.06), margin: "0 0 16px" }} />

              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 24px", display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                {plan.features.map((f, i) => (
                  <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 13, color: tokens.textAlpha(0.65) }}>
                    <span style={{ color: plan.popular ? PURPLE : "rgba(var(--et-ink-rgb),0.4)", flexShrink: 0 }}>✓</span>
                    {t(f[0], f[1])}
                  </li>
                ))}
              </ul>

              {"custom" in plan && plan.custom ? (
                <a
                  href="mailto:support@szyqai.com"
                  style={{
                    display: "block", width: "100%", padding: "13px", borderRadius: 10,
                    boxSizing: "border-box", textDecoration: "none",
                    border: "1px solid rgba(var(--et-accent-rgb),0.35)",
                    background: "transparent", color: tokens.text,
                    fontSize: 14, fontWeight: 700, textAlign: "center", fontFamily: FONT,
                  }}
                >
                  {t("联系我们", "Contact Us")}
                </a>
              ) : (
                <button
                  onClick={() =>
                    openPlan(
                      plan.name, plan.nameEn, plan.price, plan.credits,
                      `¥${plan.price.toLocaleString()}/年 · ${plan.seats}席位`,
                      `¥${plan.price.toLocaleString()}/yr · ${plan.seats} seats`,
                    )
                  }
                  style={{
                    width: "100%", padding: "13px", borderRadius: 10, boxSizing: "border-box",
                    border: plan.popular ? "none" : "1px solid rgba(var(--et-accent-rgb),0.35)",
                    background: plan.popular ? "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))" : "transparent",
                    color: plan.popular ? "#fff" : tokens.text,
                    fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: FONT,
                  }}
                >
                  {t("立即购买", "Buy Now")}
                </button>
              )}
            </div>
          ))}
        </div>

        {divider}

        {/* ── 算力包 ── */}
        <SectionHeading title="算力包充值" titleEn="Credit Packs" sub="一次性充值·1年有效·充得越多单价越低" subEn="One-time top-up · valid 1 year · bulk discounts" t={t} />

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)", gap: isMobile ? 12 : 16 }}>
          {CREDIT_PACKS.map(pack => {
            const total = pack.base + pack.bonus;
            return (
              <div
                key={pack.price}
                style={{
                  background: "rgba(var(--et-ink-rgb),0.02)",
                  border: `1px solid ${tokens.borderAlpha(0.08)}`,
                  borderRadius: 14,
                  padding: "20px 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
                  <span style={{ fontSize: 12, color: tokens.textAlpha(0.5) }}>¥</span>
                  <span style={{ fontSize: 32, fontWeight: 900 }}>{pack.price}</span>
                </div>
                <div>
                  <p style={{ fontSize: 15, fontWeight: 800, color: "#fff", margin: "0 0 2px" }}>
                    {total.toLocaleString()} {t("算力", "credits")}
                  </p>
                  {pack.bonus > 0 && (
                    <p style={{ fontSize: 11, color: PURPLE, margin: 0, fontWeight: 700 }}>
                      {t(`基础 ${pack.base} + 赠 ${pack.bonus}`, `${pack.base} base + ${pack.bonus} bonus`)}
                    </p>
                  )}
                </div>
                <p style={{ fontSize: 11, color: tokens.textAlpha(0.35), margin: "2px 0 10px" }}>
                  {t(`约 ¥${(pack.price / total).toFixed(3)}/算力`, `~¥${(pack.price / total).toFixed(3)}/credit`)}
                </p>
                <button
                  onClick={() =>
                    openPlan(
                      `算力包 ¥${pack.price}`, `Credit Pack ¥${pack.price}`,
                      pack.price, total,
                      `¥${pack.price} · ${total}算力（1年有效）`,
                      `¥${pack.price} · ${total} credits (1 yr)`,
                    )
                  }
                  style={{
                    width: "100%", padding: "9px", borderRadius: 8, border: "1px solid rgba(var(--et-accent-rgb),0.35)",
                    background: "transparent", color: tokens.text,
                    fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: FONT,
                  }}
                >
                  {t("充值", "Top Up")}
                </button>
              </div>
            );
          })}
        </div>

        {divider}

        {/* ── 各功能算力消耗 ── */}
        <SectionHeading title="各功能算力消耗" titleEn="Feature Costs" sub="生成前实时显示「本次消耗 N 算力」" subEn="Shown in real-time before each generation" t={t} />

        {/* Image generation */}
        <p style={{ fontSize: 13, fontWeight: 700, color: tokens.textAlpha(0.55), margin: "0 0 10px", textTransform: "uppercase", letterSpacing: 0.5 }}>
          {t("图片生成", "Image Generation")}
        </p>
        <div style={{ overflowX: "auto", marginBottom: 28 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.1)}` }}>
                <th style={{ textAlign: "left", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600 }}>{t("功能", "Feature")}</th>
                <th style={{ textAlign: "right", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600, whiteSpace: "nowrap" }}>{t("算力消耗", "Credits")}</th>
              </tr>
            </thead>
            <tbody>
              {IMG_COSTS.map(([name, nameEn, cost, costEn], i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.05)}` }}>
                  <td style={{ padding: "10px 12px", color: tokens.textAlpha(0.7) }}>{t(name, nameEn)}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", color: PURPLE, fontWeight: 700, whiteSpace: "nowrap" }}>{t(cost, costEn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Video generation */}
        <p style={{ fontSize: 13, fontWeight: 700, color: tokens.textAlpha(0.55), margin: "0 0 10px", textTransform: "uppercase", letterSpacing: 0.5 }}>
          {t("视频生成（按秒 × 清晰度）", "Video Generation (per sec × resolution)")}
        </p>
        <div style={{ overflowX: "auto", marginBottom: 28 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.1)}` }}>
                <th style={{ textAlign: "left", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600 }}>{t("清晰度", "Resolution")}</th>
                <th style={{ textAlign: "right", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600, whiteSpace: "nowrap" }}>{t("算力 / 秒", "Credits/sec")}</th>
                <th style={{ textAlign: "right", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600, whiteSpace: "nowrap" }}>{t("5秒示例", "5s example")}</th>
              </tr>
            </thead>
            <tbody>
              {VIDEO_COSTS.map((row, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.05)}` }}>
                  <td style={{ padding: "10px 12px", color: tokens.textAlpha(0.7), fontWeight: 700 }}>{row.res}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", color: PURPLE, fontWeight: 700 }}>{row.perSec}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", color: tokens.textAlpha(0.5) }}>{row.per5s}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Other costs */}
        <p style={{ fontSize: 13, fontWeight: 700, color: tokens.textAlpha(0.55), margin: "0 0 10px", textTransform: "uppercase", letterSpacing: 0.5 }}>
          {t("数字人 / AI工具", "Avatar & AI Tools")}
        </p>
        <div style={{ overflowX: "auto", marginBottom: 28 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.1)}` }}>
                <th style={{ textAlign: "left", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600 }}>{t("功能", "Feature")}</th>
                <th style={{ textAlign: "right", padding: "8px 12px", color: tokens.textAlpha(0.45), fontWeight: 600, whiteSpace: "nowrap" }}>{t("算力消耗", "Credits")}</th>
              </tr>
            </thead>
            <tbody>
              {OTHER_COSTS.map(([name, nameEn, cost, costEn], i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${tokens.borderAlpha(0.05)}` }}>
                  <td style={{ padding: "10px 12px", color: tokens.textAlpha(0.7) }}>{t(name, nameEn)}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", color: cost === "免费" ? "#4ade80" : PURPLE, fontWeight: 700, whiteSpace: "nowrap" }}>
                    {t(cost, costEn)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {divider}

        {/* ── 定价规则说明 ── */}
        <div
          style={{
            background: "rgba(var(--et-ink-rgb),0.02)",
            border: `1px solid ${tokens.borderAlpha(0.06)}`,
            borderRadius: 14,
            padding: isMobile ? "20px 18px" : "24px 28px",
            marginBottom: 40,
          }}
        >
          <p style={{ fontSize: 13, fontWeight: 700, color: tokens.textAlpha(0.55), margin: "0 0 14px" }}>
            {t("定价规则说明", "Pricing Rules")}
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {[
              ["基准：¥1 = 10 算力；充值越多、会员越高，单价越低", "Baseline: ¥1 = 10 credits; more credits = lower per-credit price"],
              ["生成前实时显示「本次消耗 N 算力」", "Real-time cost shown before each generation"],
              ["算力包有效期 1 年，到期清零", "Credit packs valid for 1 year; expire on due date"],
              ["连续订阅会员可叠加算力", "Active subscribers may stack credits across renewals"],
              ["数字人按标准算力计费，不参与会员折扣", "Avatar/digital human billed at standard rate, not discounted"],
            ].map(([zh, en], i) => (
              <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, color: tokens.textAlpha(0.6) }}>
                <span style={{ color: tokens.textAlpha(0.3), flexShrink: 0 }}>·</span>
                {t(zh, en)}
              </li>
            ))}
          </ul>
        </div>

        <p style={{ textAlign: "center", fontSize: 13, color: tokens.textAlpha(0.3), marginBottom: 40 }}>
          {t("需要定制企业方案或有疑问？", "Need a custom enterprise plan or have questions?")}
          <a href="mailto:support@szyqai.com" style={{ color: tokens.accent, marginLeft: 4, textDecoration: "none" }}>
            {t("联系我们", "Contact us")}
          </a>
        </p>
      </div>

      {/* Payment modal */}
      {selectedItem && (
        <PaymentModal
          item={selectedItem}
          pkg={packages.find(p => p.title === selectedItem.name)}
          packagesLoaded={packagesLoaded}
          onClose={() => setSelectedItem(null)}
        />
      )}
    </div>
  );
}
