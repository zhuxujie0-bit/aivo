"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

// ---- Brand lock ----
const BG = "#0d0d1a";
const CARD = "#1a1a2e";
const PURPLE = "#6B4EFF";
const FONT = "'Noto Sans SC', sans-serif";

// 合约种子清单 —— 仅在 /api/payment/packages 返回空（库/迁移未就绪）时用于展示。
// 注意：种子 id 为占位符（真实 id 是服务端随机 UUID），故回退态下「立即支付」禁用。
const SEED_PACKAGES: PkgView[] = [
  { packageId: "", title: "体验包", amountFen: 990, credits: 100 },
  { packageId: "", title: "标准包", amountFen: 4900, credits: 600 },
  { packageId: "", title: "专业包", amountFen: 9900, credits: 1300 },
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
  amountFen?: number;
  credits?: number;
  error?: string;
}

interface StatusResp {
  status?: "pending" | "paid" | "failed" | "expired";
  balance?: number | null;
  error?: string;
}

const POLL_MS = 2000;
const MAX_POLL_MS = 5 * 60 * 1000; // ~5min, 对齐订单 10min 过期窗口

export default function TopUpModal({
  open,
  onClose,
  onPaid,
}: {
  open: boolean;
  onClose: () => void;
  onPaid?: (balance: number) => void;
}) {
  const [packages, setPackages] = useState<PkgView[]>([]);
  const [pkgsLoaded, setPkgsLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("");
  const [phase, setPhase] = useState<Phase>("pick");
  const [errMsg, setErrMsg] = useState<string>("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [paidBalance, setPaidBalance] = useState<number | null>(null);

  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollStart = useRef<number>(0);
  const orderIdRef = useRef<string>("");

  const clearPoll = useCallback(() => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  // 关闭时彻底重置，避免下次打开残留旧二维码/轮询。
  const resetAndClose = useCallback(() => {
    clearPoll();
    setPhase("pick");
    setQrDataUrl("");
    setErrMsg("");
    setPaidBalance(null);
    orderIdRef.current = "";
    onClose();
  }, [clearPoll, onClose]);

  // 加载套餐：优先后端目录，空则回退合约种子清单（展示态）。
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPkgsLoaded(false);
    fetch("/api/payment/packages?type=topup")
      .then((r) => r.json())
      .then((data: { packages?: PkgView[] }) => {
        if (cancelled) return;
        const list = Array.isArray(data?.packages) && data.packages.length > 0 ? data.packages : SEED_PACKAGES;
        setPackages(list);
        const firstBuyable = list.find((p) => p.packageId) || list[0];
        setSelectedId(firstBuyable?.packageId || "");
        setPkgsLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setPackages(SEED_PACKAGES);
        setSelectedId("");
        setPkgsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // 卸载/关闭清理轮询。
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
        // 网络抖动不直接判失败，继续轮询。
        if (orderIdRef.current === orderId) pollTimer.current = setTimeout(poll, POLL_MS);
      });
  }, [clearPoll, onPaid]);

  const startPayment = useCallback(async () => {
    if (!selectedId) return; // 回退展示态：无真实 packageId 不下单
    setPhase("creating");
    setErrMsg("");
    setQrDataUrl("");
    try {
      const res = await fetch("/api/payment/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId: selectedId }),
      });
      const data: CreateResp = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.orderId || !data.qrContent) {
        setErrMsg(data.error ? `下单失败：${data.error}` : "下单失败，请重试");
        setPhase("error");
        return;
      }
      // 把 qrContent 字符串渲染成可扫二维码（白底为二维码必需衬底，非品牌色）。
      const url = await QRCode.toDataURL(data.qrContent, {
        margin: 1,
        width: 320,
        color: { dark: "#0d0d1a", light: "#ffffff" },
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
  }, [selectedId, poll, clearPoll]);

  const retry = useCallback(() => {
    clearPoll();
    orderIdRef.current = "";
    setQrDataUrl("");
    setErrMsg("");
    setPhase("pick");
  }, [clearPoll]);

  // 支付成功后短暂展示再自动关闭。
  useEffect(() => {
    if (phase !== "paid") return;
    const t = setTimeout(resetAndClose, 1800);
    return () => clearTimeout(t);
  }, [phase, resetAndClose]);

  if (!open) return null;

  const selectedPkg = packages.find((p) => p.packageId === selectedId);
  const isFallback = pkgsLoaded && packages.every((p) => !p.packageId);

  return (
    <div
      onClick={resetAndClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(5,5,12,0.72)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 16,
        fontFamily: FONT,
        backdropFilter: "blur(3px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(420px, 92vw)",
          maxHeight: "90vh",
          overflowY: "auto",
          background: CARD,
          borderRadius: 18,
          border: "1px solid rgba(107,78,255,0.25)",
          boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
          padding: "24px 22px 26px",
          position: "relative",
        }}
      >
        {/* Close */}
        <button
          onClick={resetAndClose}
          aria-label="关闭"
          style={{
            position: "absolute",
            top: 14,
            right: 14,
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: BG,
            border: "1px solid rgba(255,255,255,0.1)",
            color: "rgba(255,255,255,0.6)",
            fontSize: 16,
            lineHeight: 1,
            cursor: "pointer",
          }}
        >
          ×
        </button>

        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: "0 0 4px" }}>充值算力</h2>
        <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", margin: "0 0 18px" }}>
          选择套餐，使用支付宝扫码支付
        </p>

        {/* ---- PICK ---- */}
        {(phase === "pick" || phase === "creating" || phase === "error") && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
              {!pkgsLoaded && (
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", padding: "12px 0" }}>套餐加载中…</div>
              )}
              {pkgsLoaded &&
                packages.map((p, i) => {
                  const active = !!p.packageId && p.packageId === selectedId;
                  return (
                    <button
                      key={p.packageId || `seed-${i}`}
                      onClick={() => p.packageId && setSelectedId(p.packageId)}
                      disabled={!p.packageId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "14px 16px",
                        borderRadius: 12,
                        background: BG,
                        border: active ? `1.5px solid ${PURPLE}` : "1.5px solid rgba(255,255,255,0.08)",
                        cursor: p.packageId ? "pointer" : "not-allowed",
                        textAlign: "left",
                        boxShadow: active ? "0 0 0 3px rgba(107,78,255,0.18)" : "none",
                        transition: "border-color 0.15s, box-shadow 0.15s",
                      }}
                    >
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{p.title}</span>
                        <span style={{ fontSize: 12, color: PURPLE, fontWeight: 600 }}>{p.credits} 算力</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 1, color: "#fff" }}>
                        <span style={{ fontSize: 14, opacity: 0.7 }}>¥</span>
                        <span style={{ fontSize: 22, fontWeight: 700 }}>{(p.amountFen / 100).toFixed(2)}</span>
                      </div>
                    </button>
                  );
                })}
            </div>

            {/* 支付方式：当前仅支付宝，默认选中 */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginBottom: 8 }}>支付方式</div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "11px 14px",
                  borderRadius: 12,
                  background: BG,
                  border: `1.5px solid ${PURPLE}`,
                }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 4,
                    background: "#1677FF",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#fff",
                  }}
                >
                  支
                </span>
                <span style={{ fontSize: 13, color: "#fff", fontWeight: 500, flex: 1 }}>支付宝</span>
                <span style={{ fontSize: 11, color: PURPLE }}>● 已选</span>
              </div>
            </div>

            {isFallback && (
              <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", margin: "0 0 12px", lineHeight: 1.5 }}>
                套餐目录暂不可用（需执行 0002 迁移）。当前为示例展示，支付暂不可用。
              </p>
            )}

            {phase === "error" && (
              <p style={{ fontSize: 12, color: "#ff6b6b", margin: "0 0 12px" }}>{errMsg}</p>
            )}

            <button
              onClick={startPayment}
              disabled={!selectedId || phase === "creating"}
              style={{
                width: "100%",
                padding: "13px 0",
                borderRadius: 12,
                border: "none",
                background: !selectedId ? "rgba(107,78,255,0.35)" : PURPLE,
                color: "#fff",
                fontSize: 15,
                fontWeight: 700,
                cursor: !selectedId || phase === "creating" ? "not-allowed" : "pointer",
                fontFamily: FONT,
              }}
            >
              {phase === "creating"
                ? "正在生成二维码…"
                : phase === "error"
                ? "重试"
                : selectedPkg
                ? `立即支付 ¥${(selectedPkg.amountFen / 100).toFixed(2)}`
                : "立即支付"}
            </button>
          </>
        )}

        {/* ---- POLLING (QR) ---- */}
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
            <div style={{ textAlign: "center" }}>
              <p style={{ fontSize: 14, color: "#fff", fontWeight: 600, margin: "0 0 4px" }}>请用支付宝扫码支付</p>
              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", margin: 0 }}>
                扫码后将自动到账，请勿关闭本窗口
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: PURPLE, fontSize: 12 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: PURPLE,
                  animation: "pixelPulse 1.2s ease-in-out infinite",
                }}
              />
              等待支付中…
            </div>
          </div>
        )}

        {/* ---- PAID ---- */}
        {phase === "paid" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0" }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background: "rgba(107,78,255,0.15)",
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
              <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: 0 }}>
                当前算力余额：<span style={{ color: PURPLE, fontWeight: 700 }}>{paidBalance}</span>
              </p>
            )}
          </div>
        )}

        {/* ---- EXPIRED ---- */}
        {phase === "expired" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "12px 0" }}>
            <p style={{ fontSize: 15, fontWeight: 600, color: "#fff", margin: 0 }}>二维码已过期</p>
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", margin: 0 }}>请重新发起支付</p>
            <button
              onClick={retry}
              style={{
                width: "100%",
                padding: "12px 0",
                borderRadius: 12,
                border: "none",
                background: PURPLE,
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: FONT,
              }}
            >
              重新发起
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
