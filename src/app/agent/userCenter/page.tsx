"use client";

import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { logout } from "@/lib/logout";
import { PRESET_AVATARS } from "@/lib/avatars";
import AbstractAvatar, { avatarSeed } from "@/components/Auth/AbstractAvatar";
import { useTheme } from "@/components/uiPrefs";
import EnterpriseAccountPanel from "@/components/enterprise-account/EnterpriseAccountPanel";

interface PayoutProfile {
  payoutMethod: "alipay" | "bank";
  accountName: string;
  alipayAccount: string;
  bankName: string;
  bankCardNo: string;
}

interface UserProfile {
  id: string;
  phone: string;
  nickname: string;
  avatarUrl: string;
  credits: number;
  createdAt: string;
  cashPendingFen: number;
  cashAvailableFen: number;
  cashTotalFen: number;
  payoutProfile: PayoutProfile | null;
}

const AVATAR_CHANGED_EVENT = "engintel:avatar-changed";

interface LedgerEntry {
  id: string;
  kind?: "credit" | "cash";
  delta?: number;
  balance_after?: number;
  reason: string;
  direction?: "income" | "expense";
  amount_fen?: number;
  status?: string;
  payout_method?: "alipay" | "bank";
  created_at: string;
}

const MIN_WITHDRAWAL_FEN = 10_000;

const REASON_LABELS: Record<string, string> = {
  topup: "算力充值",
  "image-generate": "生成图片",
  "detail-page": "生成详情图",
  "veo3-video": "生成视频 · Veo3",
  "seeddance-video": "生成视频 · SeedDance",
  "video-veo3": "生成视频 · Veo3",
  "video-seeddance": "生成视频 · SeedDance",
  cutout: "智能抠图",
  outpaint: "智能扩图",
  inpaint: "局部重绘",
  recolor: "智能改色",
  translate: "图片翻译",
  upscale: "高清放大",
  regenerate: "重新生成",
  enhance: "画质增强",
  scene: "场景替换",
  "text-removal": "文字消除",
  "referral-cash-pending": "返佣待结算",
  "referral-cash-available": "返佣到账",
  "referral-cash-reviewing": "返佣提现审核中",
  "withdrawal-request": "提现申请",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.05)",
  color: "#fff",
  fontSize: 15,
  outline: "none",
  boxSizing: "border-box",
  fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
  transition: "border-color 0.2s",
};

const readOnlyStyle: React.CSSProperties = {
  ...inputStyle,
  background: "rgba(255,255,255,0.03)",
  color: "rgba(255,255,255,0.5)",
  cursor: "not-allowed",
};

const labelStyle: React.CSSProperties = {
  fontSize: 13,
  color: "rgba(255,255,255,0.5)",
  marginBottom: 6,
  fontWeight: 500,
};

const sectionCardStyle: React.CSSProperties = {
  background: "#111118",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 16,
  padding: "24px",
};

function reasonLabel(reason: string): string {
  if (REASON_LABELS[reason]) return REASON_LABELS[reason];
  if (reason?.startsWith("video-")) return "生成视频";
  if (reason?.startsWith("refund:")) return "失败退款";
  return reason || "算力变动";
}

function emptyPayoutProfile(method: "alipay" | "bank" = "alipay"): PayoutProfile {
  return {
    payoutMethod: method,
    accountName: "",
    alipayAccount: "",
    bankName: "",
    bankCardNo: "",
  };
}

function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatFen(fen: number): string {
  return `¥${(Math.max(0, fen) / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function parseYuanInput(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const match = trimmed.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return Number.NaN;
  const whole = Number(match[1] ?? "0");
  const decimal = (match[2] ?? "").padEnd(2, "0");
  return whole * 100 + Number(decimal || "0");
}

function sanitizeAmountInput(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const normalized = cleaned.startsWith(".") ? `0${cleaned}` : cleaned;
  const match = normalized.match(/^(\d+)(?:\.(\d{0,2})?)?/);
  if (!match) return "";
  const intPart = (match[1] ?? "").replace(/^0+(?=\d)/, "");
  const hasDot = normalized.includes(".");
  if (!hasDot) return intPart;
  return `${intPart || "0"}.${match[2] ?? ""}`;
}

function validatePayoutForm(form: PayoutProfile): string {
  if (!form.accountName.trim()) return "请填写收款人姓名";
  if (form.payoutMethod === "alipay") {
    if (!form.alipayAccount.trim()) return "请填写支付宝账号";
  } else if (!form.bankName.trim() || !form.bankCardNo.trim()) {
    return "请填写银行卡开户行和卡号";
  }
  return "";
}

function ledgerMeta(entry: LedgerEntry): { amountText: string; amountColor: string; detailText: string } {
  if (entry.kind === "cash") {
    const amount = Math.abs(Number(entry.amount_fen ?? 0));
    const isIncome = entry.direction !== "expense";
    const detailText =
      entry.reason === "withdrawal-request"
        ? `${entry.payout_method === "bank" ? "银行卡" : "支付宝"} · ${entry.status === "pending" ? "待处理" : entry.status === "paid" ? "已打款" : entry.status === "rejected" ? "已拒绝" : "处理中"}`
        : entry.reason === "referral-cash-pending"
          ? "待结算"
          : entry.reason === "referral-cash-reviewing"
            ? "审核中"
            : "可提现";
    return {
      amountText: `${isIncome ? "+" : "-"}${formatFen(amount)}`,
      amountColor: isIncome ? "#4ade80" : "#f59e0b",
      detailText,
    };
  }

  const delta = Number(entry.delta ?? 0);
  return {
    amountText: `${delta > 0 ? "+" : ""}${delta} 算力`,
    amountColor: delta > 0 ? "#4ade80" : "#9B6BFF",
    detailText: `余额 ${entry.balance_after ?? 0}`,
  };
}

export default function UserCenterPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { tokens, mode } = useTheme();
  const isLight = mode === "light";

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);

  const [profileSaving, setProfileSaving] = useState(false);
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [nickname, setNickname] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<"alipay" | "bank">("alipay");
  const [payoutForm, setPayoutForm] = useState<PayoutProfile>(emptyPayoutProfile());
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);

  const applyProfile = useCallback((data: UserProfile, syncEditableState = true) => {
    setProfile(data);
    if (syncEditableState) {
      setNickname(data.nickname || "");
      setSelectedAvatar(data.avatarUrl || "");
      const nextPayout = data.payoutProfile
        ? data.payoutProfile
        : emptyPayoutProfile("alipay");
      setPayoutMethod(nextPayout.payoutMethod);
      setPayoutForm(nextPayout);
    }
  }, []);

  const loadProfile = useCallback(async (syncEditableState = true) => {
    const res = await fetch("/api/user/me");
    if (res.status === 401) {
      router.push("/login?redirect=/agent/userCenter");
      return false;
    }
    if (!res.ok) {
      throw new Error("加载用户信息失败");
    }
    const data = await res.json();
    applyProfile(data, syncEditableState);
    return true;
  }, [applyProfile, router]);

  const loadLedger = useCallback(async () => {
    const res = await fetch("/api/credits/ledger");
    if (!res.ok) {
      setLedger([]);
      return;
    }
    const data = await res.json();
    setLedger(Array.isArray(data.entries) ? data.entries : []);
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        await Promise.all([
          loadProfile(true),
          loadLedger(),
        ]);
      } catch {
        if (active) setError("加载用户信息失败");
      } finally {
        if (active) {
          setLoading(false);
          setLedgerLoading(false);
        }
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, [loadLedger, loadProfile]);

  useEffect(() => {
    const refreshOpenStatus = () => {
      if (document.visibilityState === "visible") {
        void loadProfile(false);
        void loadLedger();
      }
    };
    const interval = window.setInterval(refreshOpenStatus, 30_000);
    window.addEventListener("focus", refreshOpenStatus);
    document.addEventListener("visibilitychange", refreshOpenStatus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshOpenStatus);
      document.removeEventListener("visibilitychange", refreshOpenStatus);
    };
  }, [loadLedger, loadProfile]);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("请选择图片文件");
      return;
    }
    setError("");
    setSuccess("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && typeof data.url === "string" && data.url) {
        setSelectedAvatar(data.url);
      } else {
        setError(data.error ? "上传失败" : "上传失败，请重试");
      }
    } catch {
      setError("上传失败，请检查网络后重试");
    } finally {
      setUploading(false);
    }
  }, []);

  const handleSaveProfile = useCallback(async () => {
    setError("");
    setSuccess("");
    if (!profile) return;
    if (nickname.trim().length > 50) {
      setError("昵称不能超过50个字符");
      return;
    }
    setProfileSaving(true);
    try {
      const res = await fetch("/api/user/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: nickname.trim(), avatarUrl: selectedAvatar }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "保存失败");
        return;
      }

      applyProfile(data, true);
      setSuccess("资料已保存");
      window.setTimeout(() => setSuccess(""), 2500);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(AVATAR_CHANGED_EVENT, { detail: { avatarUrl: data.avatarUrl || "" } }),
        );
      }
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setProfileSaving(false);
    }
  }, [applyProfile, nickname, profile, selectedAvatar]);

  const handleSavePayout = useCallback(async () => {
    setError("");
    setSuccess("");
    const payload: PayoutProfile = {
      payoutMethod,
      accountName: payoutForm.accountName.trim(),
      alipayAccount: payoutForm.alipayAccount.trim(),
      bankName: payoutForm.bankName.trim(),
      bankCardNo: payoutForm.bankCardNo.replace(/\s+/g, ""),
    };
    const validationError = validatePayoutForm(payload);
    if (validationError) {
      setError(validationError);
      return;
    }

    setPayoutSaving(true);
    try {
      const res = await fetch("/api/user/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payoutProfile: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "收款信息保存失败");
        return;
      }
      applyProfile(data, true);
      setSuccess("收款信息已保存");
      window.setTimeout(() => setSuccess(""), 2500);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPayoutSaving(false);
    }
  }, [applyProfile, payoutForm, payoutMethod]);

  const availableFen = profile?.cashAvailableFen ?? 0;
  const amountFen = useMemo(() => parseYuanInput(withdrawAmount), [withdrawAmount]);
  const payoutValidationError = useMemo(() => validatePayoutForm({ ...payoutForm, payoutMethod }), [payoutForm, payoutMethod]);

  const withdrawDisabledReason = useMemo(() => {
    if (!profile) return "加载中";
    if (availableFen < MIN_WITHDRAWAL_FEN) return "可提现余额满 ¥100.00 后才可申请提现";
    if (!withdrawAmount.trim()) return "请输入提现金额";
    if (Number.isNaN(amountFen) || amountFen <= 0) return "请输入正确的提现金额";
    if (amountFen < MIN_WITHDRAWAL_FEN) return "单次提现金额不能低于 ¥100.00";
    if (amountFen > availableFen) return "提现金额不能超过可提现余额";
    if (payoutValidationError) return payoutValidationError;
    return "";
  }, [amountFen, availableFen, payoutValidationError, profile, withdrawAmount]);

  const handleOpenWithdrawConfirm = useCallback(() => {
    setError("");
    setSuccess("");
    if (withdrawDisabledReason) {
      setError(withdrawDisabledReason);
      return;
    }
    setWithdrawModalOpen(false);
    setConfirmChecked(false);
    setConfirmOpen(true);
  }, [withdrawDisabledReason]);

  const handleConfirmWithdrawal = useCallback(async () => {
    if (!profile || !confirmChecked || withdrawDisabledReason) return;

    setWithdrawSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const payload = {
        amountFen,
        payoutMethod,
        accountName: payoutForm.accountName.trim(),
        alipayAccount: payoutForm.alipayAccount.trim(),
        bankName: payoutForm.bankName.trim(),
        bankCardNo: payoutForm.bankCardNo.replace(/\s+/g, ""),
      };
      const res = await fetch("/api/referrals/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "提现申请提交失败");
        return;
      }

      setProfile((current) => (
        current
          ? {
              ...current,
              cashAvailableFen: Math.max(0, current.cashAvailableFen - amountFen),
              payoutProfile: data.payoutProfile ?? payload,
            }
          : current
      ));
      setPayoutForm((current) => ({
        ...current,
        ...payload,
      }));
      setWithdrawAmount("");
      setWithdrawModalOpen(false);
      setConfirmOpen(false);
      setConfirmChecked(false);
      setSuccess("提现申请已提交，请等待审核打款");
      window.setTimeout(() => setSuccess(""), 3000);
      setLedgerLoading(true);
      try {
        await loadLedger();
      } finally {
        setLedgerLoading(false);
      }
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setWithdrawSubmitting(false);
    }
  }, [amountFen, confirmChecked, loadLedger, payoutForm, payoutMethod, profile, withdrawDisabledReason]);

  if (loading) {
    return (
      <div style={{
        minHeight: "100dvh",
        background: tokens.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: isLight ? "rgba(20,21,26,0.55)" : "rgba(255,255,255,0.5)",
        fontSize: 15,
        fontFamily: "'Noto Sans SC', sans-serif",
      }}>
        加载中...
      </div>
    );
  }

  const seed = avatarSeed(profile?.phone, nickname);
  const pageBg = tokens.bg;
  const panelBg = isLight ? "#ffffff" : "#0d0d1a";
  const cardBg = isLight ? "#ffffff" : "#111118";
  const cardBorder = isLight ? "1px solid rgba(20,21,26,0.10)" : "1px solid rgba(255,255,255,0.08)";
  const cardShadow = isLight ? "0 10px 30px rgba(20,21,26,0.06)" : "none";
  const titleColor = isLight ? "#14151a" : "#fff";
  const subTextColor = isLight ? "rgba(20,21,26,0.58)" : "rgba(255,255,255,0.5)";
  const softTextColor = isLight ? "rgba(20,21,26,0.42)" : "rgba(255,255,255,0.42)";
  const mutedTextColor = isLight ? "rgba(20,21,26,0.35)" : "rgba(255,255,255,0.35)";
  const surfaceSoft = isLight ? "#f6f7fb" : "rgba(255,255,255,0.03)";
  const surfaceBorder = isLight ? "1px solid rgba(20,21,26,0.08)" : "1px solid rgba(255,255,255,0.06)";
  const fieldStyle: CSSProperties = {
    ...inputStyle,
    border: isLight ? "1px solid rgba(20,21,26,0.12)" : inputStyle.border,
    background: isLight ? "#ffffff" : inputStyle.background,
    color: isLight ? "#14151a" : inputStyle.color,
    boxShadow: isLight ? "0 1px 2px rgba(20,21,26,0.03)" : "none",
  };
  const disabledFieldStyle: CSSProperties = {
    ...readOnlyStyle,
    border: isLight ? "1px solid rgba(20,21,26,0.10)" : readOnlyStyle.border,
    background: isLight ? "#f5f6fa" : readOnlyStyle.background,
    color: isLight ? "rgba(20,21,26,0.48)" : readOnlyStyle.color,
  };
  const fieldLabelStyle: CSSProperties = {
    ...labelStyle,
    color: isLight ? "rgba(20,21,26,0.56)" : labelStyle.color,
  };
  const cardStyle: CSSProperties = {
    ...sectionCardStyle,
    background: cardBg,
    border: cardBorder,
    boxShadow: cardShadow,
  };

  return (
    <div style={{
      minHeight: "100dvh",
      background: pageBg,
      fontFamily: "'Noto Sans SC', 'PingFang SC', sans-serif",
      padding: "20px 20px 40px",
    }}>
      <div style={{
        maxWidth: 560,
        margin: "0 auto",
        background: panelBg,
        borderRadius: isLight ? 28 : 0,
        padding: isLight ? "4px 0 0" : 0,
      }}>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 18,
        }}>
          <button
            onClick={() => router.back()}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              border: isLight ? "1px solid rgba(20,21,26,0.12)" : "1px solid rgba(255,255,255,0.1)",
              background: isLight ? "#ffffff" : "rgba(255,255,255,0.05)",
              color: isLight ? "rgba(20,21,26,0.76)" : "rgba(255,255,255,0.7)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 18,
            }}
          >
            ←
          </button>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: titleColor, margin: 0, letterSpacing: 1 }}>
            个人中心
          </h1>
        </div>

        {(error || success) && (
          <div style={{
            marginBottom: 16,
            borderRadius: 12,
            border: `1px solid ${error ? "rgba(255,107,107,0.28)" : "rgba(74,222,128,0.28)"}`,
            background: error ? "rgba(255,107,107,0.08)" : "rgba(74,222,128,0.08)",
            color: error ? "#ff8585" : "#4ade80",
            padding: "12px 14px",
            fontSize: 13,
            lineHeight: 1.5,
          }}>
            {error || success}
          </div>
        )}

        <div style={{
          background: "linear-gradient(135deg, rgba(107,78,255,0.22), rgba(107,78,255,0.06))",
          border: "1px solid rgba(107,78,255,0.35)",
          borderRadius: 16,
          padding: "20px 24px",
          marginBottom: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}>
          <div>
            <div style={{ fontSize: 12, color: isLight ? "rgba(255,255,255,0.82)" : "rgba(255,255,255,0.55)", marginBottom: 4 }}>
              算力余额
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 13, color: "#9B6BFF" }}>✦</span>
              <span style={{ fontSize: 30, fontWeight: 800, color: "#fff", lineHeight: 1 }}>
                {profile?.credits ?? 0}
              </span>
            </div>
          </div>
          <button
            onClick={() => router.push("/agent/pricing")}
            style={{
              padding: "10px 20px",
              borderRadius: 12,
              border: "none",
              background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
              color: "#fff",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
              whiteSpace: "nowrap",
            }}
          >
            充值算力
          </button>
        </div>

        <EnterpriseAccountPanel isLight={isLight} />

        <div style={{ ...cardStyle, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 16, gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, color: titleColor, margin: 0 }}>返佣钱包</h2>
              <p style={{ fontSize: 12, color: isLight ? "rgba(20,21,26,0.46)" : "rgba(255,255,255,0.38)", margin: "6px 0 0" }}>
                可提现余额达到 ¥100.00 后可发起提现申请
              </p>
            </div>
            <div style={{
              padding: "8px 10px",
              borderRadius: 10,
              background: isLight ? "#f6f7fb" : "rgba(255,255,255,0.04)",
              border: surfaceBorder,
              minWidth: 116,
            }}>
              <div style={{ fontSize: 11, color: isLight ? "rgba(20,21,26,0.45)" : "rgba(255,255,255,0.45)", marginBottom: 4 }}>可提现</div>
              <div style={{ fontSize: 20, color: titleColor, fontWeight: 800 }}>{formatFen(profile?.cashAvailableFen ?? 0)}</div>
            </div>
          </div>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 10,
            marginBottom: 20,
          }}>
            {[
              { label: "待结算", value: formatFen(profile?.cashPendingFen ?? 0) },
              { label: "可提现", value: formatFen(profile?.cashAvailableFen ?? 0) },
              { label: "累计返佣", value: formatFen(profile?.cashTotalFen ?? 0) },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  borderRadius: 12,
                  border: surfaceBorder,
                  background: surfaceSoft,
                  padding: "14px 12px",
                }}
              >
                <div style={{ fontSize: 11, color: softTextColor, marginBottom: 8 }}>{item.label}</div>
                <div style={{ fontSize: 18, color: titleColor, fontWeight: 700, wordBreak: "break-word" }}>{item.value}</div>
              </div>
            ))}
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
            padding: "16px 18px",
            borderRadius: 14,
            background: surfaceSoft,
            border: surfaceBorder,
          }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <div style={{ fontSize: 12, color: isLight ? "rgba(20,21,26,0.45)" : "rgba(255,255,255,0.45)" }}>当前收款信息</div>
              <div style={{ fontSize: 14, color: titleColor, fontWeight: 700 }}>
                {payoutMethod === "bank" ? "银行卡" : "支付宝"}
              </div>
              <div style={{ fontSize: 12, color: subTextColor, wordBreak: "break-word" }}>
                {payoutForm.accountName
                  ? `${payoutForm.accountName} · ${payoutMethod === "bank"
                    ? `${payoutForm.bankName || "未填写"} ${payoutForm.bankCardNo || ""}`.trim()
                    : payoutForm.alipayAccount || "未填写"}`
                  : "尚未保存收款信息"}
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  setWithdrawModalOpen(true);
                  setError("");
                  setSuccess("");
                }}
                style={{
                  padding: "12px 16px",
                  borderRadius: 10,
                  border: isLight ? "1px solid rgba(20,21,26,0.12)" : "1px solid rgba(255,255,255,0.08)",
                  background: isLight ? "#ffffff" : "rgba(255,255,255,0.04)",
                  color: titleColor,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                管理提现
              </button>
              <button
                type="button"
                onClick={() => {
                  setWithdrawModalOpen(true);
                  setError("");
                  setSuccess("");
                }}
                disabled={availableFen < MIN_WITHDRAWAL_FEN}
                style={{
                  padding: "12px 16px",
                  borderRadius: 10,
                  border: "none",
                  background: availableFen < MIN_WITHDRAWAL_FEN
                    ? "rgba(107,78,255,0.28)"
                    : "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: availableFen < MIN_WITHDRAWAL_FEN ? "default" : "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                申请提现
              </button>
            </div>
          </div>
        </div>

        <div style={{ ...cardStyle, padding: "32px", marginBottom: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
            <div style={{
              width: 96,
              height: 96,
              borderRadius: "50%",
              position: "relative",
              background: selectedAvatar ? `center/cover no-repeat url(${selectedAvatar})` : "#1a1a2e",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "3px solid rgba(107,78,255,0.35)",
              overflow: "hidden",
            }}>
              {!selectedAvatar && <AbstractAvatar seed={seed} title="用户头像" />}
              {uploading && (
                <div style={{
                  position: "absolute",
                  inset: 0,
                  background: "rgba(13,13,26,0.6)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  color: "#fff",
                }}>
                  上传中...
                </div>
              )}
            </div>

            <div style={{ width: "100%" }}>
              <div style={{ ...fieldLabelStyle, textAlign: "center" }}>选择头像</div>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: 12,
                marginTop: 4,
              }}>
                {PRESET_AVATARS.map((url) => {
                  const isSelected = selectedAvatar === url;
                  return (
                    <button
                      key={url}
                      type="button"
                      onClick={() => {
                        setSelectedAvatar(url);
                        setError("");
                        setSuccess("");
                      }}
                      aria-label="选择预设头像"
                      aria-pressed={isSelected}
                      style={{
                        position: "relative",
                        aspectRatio: "1 / 1",
                        width: "100%",
                        borderRadius: "50%",
                        padding: 0,
                        cursor: "pointer",
                        overflow: "hidden",
                        background: `center/cover no-repeat url(${url})`,
                        border: isSelected ? "2px solid #6B4EFF" : isLight ? "2px solid rgba(20,21,26,0.10)" : "2px solid rgba(255,255,255,0.1)",
                        boxShadow: isSelected ? "0 0 0 3px rgba(107,78,255,0.3)" : "none",
                        transition: "border-color 0.15s, box-shadow 0.15s",
                      }}
                    >
                      {isSelected && (
                        <span style={{
                          position: "absolute",
                          right: 2,
                          bottom: 2,
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          background: "#6B4EFF",
                          color: "#fff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 700,
                          border: `2px solid ${cardBg}`,
                        }}>
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUpload}
              style={{ display: "none" }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              style={{
                padding: "9px 18px",
                borderRadius: 10,
                border: "1px solid rgba(107,78,255,0.4)",
                background: "rgba(107,78,255,0.1)",
                color: "#9B6BFF",
                fontSize: 13,
                fontWeight: 600,
                cursor: uploading ? "default" : "pointer",
                opacity: uploading ? 0.6 : 1,
                fontFamily: "'Noto Sans SC', sans-serif",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              {uploading ? "上传中..." : "上传头像"}
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 24, marginTop: 24 }}>
            <div>
              <div style={fieldLabelStyle}>昵称</div>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="请输入昵称"
                maxLength={50}
                style={fieldStyle}
              />
            </div>

            <div>
              <div style={fieldLabelStyle}>手机号</div>
              <input
                type="text"
                value={profile?.phone || ""}
                readOnly
                style={disabledFieldStyle}
              />
            </div>

            <div>
              <div style={fieldLabelStyle}>注册时间</div>
              <input
                type="text"
                value={formatDate(profile?.createdAt || "")}
                readOnly
                style={disabledFieldStyle}
              />
            </div>

            <button
              onClick={handleSaveProfile}
              disabled={profileSaving}
              style={{
                width: "100%",
                padding: "14px",
                borderRadius: 10,
                border: "none",
                background: profileSaving
                  ? "rgba(107,78,255,0.3)"
                  : "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
                color: "#fff",
                fontSize: 16,
                fontWeight: 700,
                cursor: profileSaving ? "default" : "pointer",
                fontFamily: "'Noto Sans SC', sans-serif",
              }}
            >
              {profileSaving ? "保存中..." : "保存更改"}
            </button>
          </div>
        </div>

        <div style={{ ...cardStyle, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: titleColor, margin: 0 }}>使用明细</h2>
            <span style={{ fontSize: 12, color: mutedTextColor }}>算力 / 返佣记录</span>
          </div>

          {ledgerLoading ? (
            <p style={{ fontSize: 13, color: isLight ? "rgba(20,21,26,0.4)" : "rgba(255,255,255,0.4)", textAlign: "center", padding: "20px 0", margin: 0 }}>
              加载中...
            </p>
          ) : ledger.length === 0 ? (
            <p style={{ fontSize: 13, color: isLight ? "rgba(20,21,26,0.4)" : "rgba(255,255,255,0.4)", textAlign: "center", padding: "28px 0", margin: 0 }}>
              暂无记录
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {ledger.map((entry, index) => {
                const meta = ledgerMeta(entry);
                return (
                  <div
                    key={entry.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "12px 0",
                      borderTop: index === 0 ? "none" : surfaceBorder,
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                      <span style={{ fontSize: 14, color: titleColor, fontWeight: 500 }}>
                        {reasonLabel(entry.reason)}
                      </span>
                      <span style={{ fontSize: 12, color: isLight ? "rgba(20,21,26,0.4)" : "rgba(255,255,255,0.4)" }}>
                        {formatDateTime(entry.created_at)}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                      <span style={{ fontSize: 15, fontWeight: 700, color: meta.amountColor }}>
                        {meta.amountText}
                      </span>
                      <span style={{ fontSize: 11, color: isLight ? "rgba(20,21,26,0.32)" : "rgba(255,255,255,0.3)" }}>
                        {meta.detailText}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          onClick={() => logout(router)}
          style={{
            width: "100%",
            padding: "12px",
            borderRadius: 10,
            border: "1px solid rgba(255,80,80,0.15)",
            background: "rgba(255,80,80,0.06)",
            color: "#ff6b6b",
            fontSize: 14,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: "'Noto Sans SC', sans-serif",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          退出登录
        </button>
      </div>

      {withdrawModalOpen && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(3,4,12,0.74)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          zIndex: 45,
        }}>
          <div
            role="dialog"
            aria-modal="true"
            style={{
              width: "100%",
              maxWidth: 460,
              borderRadius: 18,
              border: cardBorder,
              background: cardBg,
              boxShadow: isLight ? "0 24px 48px rgba(20,21,26,0.16)" : "0 24px 48px rgba(0,0,0,0.35)",
              padding: "22px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 18 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, color: titleColor, fontWeight: 800 }}>提现申请</h3>
                <p style={{ margin: "8px 0 0", fontSize: 13, color: subTextColor }}>
                  可提现 {formatFen(availableFen)}，达到 ¥100.00 后可申请
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWithdrawModalOpen(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  border: isLight ? "1px solid rgba(20,21,26,0.10)" : "1px solid rgba(255,255,255,0.08)",
                  background: isLight ? "#ffffff" : "rgba(255,255,255,0.04)",
                  color: isLight ? "rgba(20,21,26,0.7)" : "rgba(255,255,255,0.7)",
                  fontSize: 18,
                  cursor: "pointer",
                }}
              >
                ×
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <div style={{ ...fieldLabelStyle, marginBottom: 10 }}>收款方式</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                {([
                  { key: "alipay", label: "支付宝" },
                  { key: "bank", label: "银行卡" },
                ] as const).map((tab) => {
                  const active = payoutMethod === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setPayoutMethod(tab.key);
                        setPayoutForm((current) => ({ ...current, payoutMethod: tab.key }));
                        setError("");
                        setSuccess("");
                      }}
                      style={{
                        padding: "12px",
                        borderRadius: 10,
                        border: active ? "1px solid rgba(107,78,255,0.6)" : isLight ? "1px solid rgba(20,21,26,0.10)" : "1px solid rgba(255,255,255,0.08)",
                        background: active ? "rgba(107,78,255,0.18)" : surfaceSoft,
                        color: active ? (isLight ? "#5b3bf0" : "#fff") : (isLight ? "rgba(20,21,26,0.72)" : "rgba(255,255,255,0.72)"),
                        fontSize: 14,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: "'Noto Sans SC', sans-serif",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <div style={fieldLabelStyle}>收款人姓名</div>
                <input
                  type="text"
                  value={payoutForm.accountName}
                  onChange={(e) => setPayoutForm((current) => ({ ...current, accountName: e.target.value }))}
                  placeholder="请填写与收款账户一致的姓名"
                  style={fieldStyle}
                />
              </div>

              {payoutMethod === "alipay" ? (
                <div>
                  <div style={fieldLabelStyle}>支付宝账号</div>
                  <input
                    type="text"
                    value={payoutForm.alipayAccount}
                    onChange={(e) => setPayoutForm((current) => ({ ...current, alipayAccount: e.target.value }))}
                    placeholder="请输入支付宝账号"
                    style={fieldStyle}
                  />
                </div>
              ) : (
                <>
                  <div>
                    <div style={fieldLabelStyle}>开户行</div>
                    <input
                      type="text"
                      value={payoutForm.bankName}
                      onChange={(e) => setPayoutForm((current) => ({ ...current, bankName: e.target.value }))}
                      placeholder="请输入银行名称或开户行"
                      style={fieldStyle}
                    />
                  </div>
                  <div>
                    <div style={fieldLabelStyle}>银行卡号</div>
                    <input
                      type="text"
                      value={payoutForm.bankCardNo}
                      onChange={(e) => setPayoutForm((current) => ({ ...current, bankCardNo: e.target.value.replace(/[^\d\s]/g, "") }))}
                      placeholder="请输入银行卡号"
                      style={fieldStyle}
                    />
                  </div>
                </>
              )}

              <div style={{
                borderRadius: 12,
                border: surfaceBorder,
                background: surfaceSoft,
                padding: "14px",
              }}>
                <div style={{ ...fieldLabelStyle, marginBottom: 8 }}>提现金额</div>
                <div style={{ position: "relative" }}>
                  <span style={{
                    position: "absolute",
                    left: 14,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: subTextColor,
                    fontSize: 15,
                  }}>
                    ¥
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={withdrawAmount}
                    onChange={(e) => {
                      setWithdrawAmount(sanitizeAmountInput(e.target.value));
                      setError("");
                      setSuccess("");
                    }}
                    placeholder={`最低 ¥100.00，最高 ${formatFen(availableFen)}`}
                    style={{ ...fieldStyle, paddingLeft: 34 }}
                  />
                </div>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  marginTop: 10,
                  flexWrap: "wrap",
                  fontSize: 12,
                  color: softTextColor,
                }}>
                  <span>最低门槛：¥100.00</span>
                  <button
                    type="button"
                    onClick={() => setWithdrawAmount((availableFen / 100).toFixed(2))}
                    disabled={availableFen < MIN_WITHDRAWAL_FEN}
                    style={{
                      padding: 0,
                      border: "none",
                      background: "transparent",
                      color: availableFen < MIN_WITHDRAWAL_FEN ? (isLight ? "rgba(20,21,26,0.28)" : "rgba(255,255,255,0.28)") : "#9B6BFF",
                      cursor: availableFen < MIN_WITHDRAWAL_FEN ? "default" : "pointer",
                      fontSize: 12,
                      fontFamily: "'Noto Sans SC', sans-serif",
                    }}
                  >
                    全部提现
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                <button
                  type="button"
                  onClick={handleSavePayout}
                  disabled={payoutSaving}
                  style={{
                    width: "100%",
                    padding: "13px 14px",
                    borderRadius: 10,
                    border: isLight ? "1px solid rgba(20,21,26,0.12)" : "1px solid rgba(255,255,255,0.08)",
                    background: isLight ? "#ffffff" : "rgba(255,255,255,0.04)",
                    color: titleColor,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: payoutSaving ? "default" : "pointer",
                    fontFamily: "'Noto Sans SC', sans-serif",
                    opacity: payoutSaving ? 0.72 : 1,
                  }}
                >
                  {payoutSaving ? "保存中..." : "保存收款信息"}
                </button>
                <button
                  type="button"
                  onClick={handleOpenWithdrawConfirm}
                  disabled={Boolean(withdrawDisabledReason) || withdrawSubmitting}
                  style={{
                    width: "100%",
                    padding: "13px 14px",
                    borderRadius: 10,
                    border: "none",
                    background: Boolean(withdrawDisabledReason) || withdrawSubmitting
                      ? "rgba(107,78,255,0.28)"
                      : "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
                    color: "#fff",
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: Boolean(withdrawDisabledReason) || withdrawSubmitting ? "default" : "pointer",
                    fontFamily: "'Noto Sans SC', sans-serif",
                  }}
                >
                  {withdrawSubmitting ? "提交中..." : "申请提现"}
                </button>
              </div>

              <p style={{ fontSize: 12, color: softTextColor, lineHeight: 1.6, margin: 0 }}>
                提现申请提交后将进入人工审核。请务必核对支付宝或银行卡信息，因收款信息填写错误造成的损失由用户自行承担责任。
              </p>
            </div>
          </div>
        </div>
      )}

      {confirmOpen && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(3,4,12,0.74)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          zIndex: 50,
        }}>
          <div
            role="dialog"
            aria-modal="true"
            style={{
              width: "100%",
              maxWidth: 420,
              borderRadius: 18,
              border: cardBorder,
              background: cardBg,
              boxShadow: isLight ? "0 24px 48px rgba(20,21,26,0.16)" : "0 24px 48px rgba(0,0,0,0.35)",
              padding: "22px",
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, color: titleColor, fontWeight: 800 }}>确认提现申请</h3>
            <p style={{ margin: "10px 0 16px", fontSize: 13, color: subTextColor, lineHeight: 1.6 }}>
              请再次 double-check / 核对收款账户信息。若因支付宝账号、银行卡号或开户姓名填写错误导致打款失败或资金损失，责任由用户本人承担。
            </p>

            <div style={{
              borderRadius: 12,
              border: surfaceBorder,
              background: surfaceSoft,
              padding: "14px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              marginBottom: 16,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                <span style={{ color: isLight ? "rgba(20,21,26,0.45)" : "rgba(255,255,255,0.45)" }}>提现金额</span>
                <strong style={{ color: titleColor }}>{formatFen(amountFen)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                <span style={{ color: isLight ? "rgba(20,21,26,0.45)" : "rgba(255,255,255,0.45)" }}>收款方式</span>
                <strong style={{ color: titleColor }}>{payoutMethod === "bank" ? "银行卡" : "支付宝"}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                <span style={{ color: isLight ? "rgba(20,21,26,0.45)" : "rgba(255,255,255,0.45)" }}>收款人</span>
                <strong style={{ color: titleColor, textAlign: "right", wordBreak: "break-word" }}>{payoutForm.accountName || "-"}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                <span style={{ color: isLight ? "rgba(20,21,26,0.45)" : "rgba(255,255,255,0.45)" }}>{payoutMethod === "bank" ? "银行卡信息" : "支付宝账号"}</span>
                <strong style={{ color: titleColor, textAlign: "right", wordBreak: "break-word" }}>
                  {payoutMethod === "bank"
                    ? `${payoutForm.bankName} ${payoutForm.bankCardNo}`.trim() || "-"
                    : payoutForm.alipayAccount || "-"}
                </strong>
              </div>
            </div>

            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 18, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span style={{ fontSize: 12, color: isLight ? "rgba(20,21,26,0.64)" : "rgba(255,255,255,0.64)", lineHeight: 1.6 }}>
                我已再次核对以上收款信息，明白因信息错误造成的损失由我自行承担责任。
              </span>
            </label>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmChecked(false);
                  setWithdrawModalOpen(true);
                }}
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: isLight ? "1px solid rgba(20,21,26,0.12)" : "1px solid rgba(255,255,255,0.08)",
                  background: isLight ? "#ffffff" : "rgba(255,255,255,0.04)",
                  color: titleColor,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                返回修改
              </button>
              <button
                type="button"
                onClick={handleConfirmWithdrawal}
                disabled={!confirmChecked || withdrawSubmitting}
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: "none",
                  background: !confirmChecked || withdrawSubmitting
                    ? "rgba(107,78,255,0.28)"
                    : "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: !confirmChecked || withdrawSubmitting ? "default" : "pointer",
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                {withdrawSubmitting ? "提交中..." : "确认提交"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
