// 算力充值 — 订单 + 套餐 + 幂等到账数据访问层。
// 复用 src/lib/supabase.ts 的 getSupabase()（service-role client），不另建 client。
import { randomBytes } from "crypto";
import { getSupabase } from "@/lib/supabase";

export interface CreditPackage {
  id: string;
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
  sort: number;
  active: boolean;
}

export interface Order {
  id: string;
  out_trade_no: string;
  user_id: string;
  package_id: string;
  provider: string;
  amount_fen: number;
  credits: number;
  status: "pending" | "paid" | "failed" | "expired";
  provider_txn_id: string | null;
  qr_content: string | null;
  created_at: string;
  paid_at: string | null;
  expires_at: string;
}

// 金额换算：库里存「分」，支付宝要「元」字符串。990 → "9.90"
export const fenToYuan = (fen: number): string => (fen / 100).toFixed(2);

// 商户订单号：≤32 字符，仅数字/字母。EG + yyyyMMddHHmmss + 6 位随机 base36 → 22 字符。
export function genOutTradeNo(): string {
  const d = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  const ts =
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds());
  const rand = randomBytes(4).readUInt32BE(0).toString(36).toUpperCase().slice(0, 6).padStart(6, "0");
  return `EG${ts}${rand}`;
}

export async function getPackage(packageId: string): Promise<CreditPackage | null> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const { data } = await supabase
    .from("credit_packages")
    .select("*")
    .eq("id", packageId)
    .eq("active", true)
    .single();
  return (data as CreditPackage) ?? null;
}

export async function listPackages(packageType?: CreditPackage["package_type"]): Promise<CreditPackage[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const all = () =>
    supabase.from("credit_packages").select("*").eq("active", true).order("sort", { ascending: true });

  let query = supabase.from("credit_packages").select("*").eq("active", true);
  if (packageType) query = query.eq("package_type", packageType);
  const { data, error } = await query.order("sort", { ascending: true });

  // 降级：package_type 列还没建（0003 迁移未跑）时，filtered 查询会报 42703。
  // 此时全部套餐都视为 topup —— topup/未指定返回全部（充值仍可用）；plan 返回空。
  if (error) {
    if (/package_type/.test(error.message) && packageType !== "plan") {
      const { data: rows } = await all();
      return (rows as CreditPackage[]) ?? [];
    }
    return [];
  }
  return (data as CreditPackage[]) ?? [];
}

// 建订单（pending），金额/算力以套餐快照为准。expires +10min。
export async function createOrder(
  userId: string,
  pkg: CreditPackage,
  outTradeNo: string,
  provider: "alipay" | "wechat" = "alipay",
): Promise<Order> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("orders")
    .insert({
      out_trade_no: outTradeNo,
      user_id: userId,
      package_id: pkg.id,
      provider,
      amount_fen: pkg.price_fen,
      credits: pkg.credits,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error("createOrder failed: " + (error?.message ?? "no row"));
  return data as Order;
}

export async function setOrderQrContent(orderId: string, qrContent: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  await supabase.from("orders").update({ qr_content: qrContent }).eq("id", orderId);
}

export async function markOrderFailed(orderId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from("orders").update({ status: "failed" }).eq("id", orderId);
}

export async function markOrderExpired(orderId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from("orders").update({ status: "expired" }).eq("id", orderId);
}

export async function getOrderById(orderId: string): Promise<Order | null> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const { data } = await supabase.from("orders").select("*").eq("id", orderId).single();
  return (data as Order) ?? null;
}

export async function getOrderByOutTradeNo(outTradeNo: string): Promise<Order | null> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const { data } = await supabase
    .from("orders")
    .select("*")
    .eq("out_trade_no", outTradeNo)
    .single();
  return (data as Order) ?? null;
}

export async function getUserBalance(userId: string): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const { data } = await supabase.from("users").select("credits").eq("id", userId).single();
  return Number((data as { credits?: number } | null)?.credits ?? 0);
}

// 该用户近 30min 内仍 pending 的订单（≤10 条）。用于轮询时主动扫单兜底：
// 用户可能开多个订单、实付的不一定是前端正在轮询的那一个。
export async function listPendingOrders(userId: string): Promise<Order[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from("orders")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "pending")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(10);
  return (data as Order[]) ?? [];
}

export interface LedgerEntry {
  id: string;
  delta: number;          // +充值 / -扣费
  balance_after: number;
  reason: string;         // topup / image-generate / veo3-video / cutout ...
  created_at: string;
}

// 该用户的算力流水（充值 + 扣费），按时间倒序。用于「使用明细」。
export async function listCreditLedger(userId: string, limit = 100): Promise<LedgerEntry[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("credit_ledger")
    .select("id, delta, balance_after, reason, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[credits] listCreditLedger failed:", error.message);
    return [];
  }
  return (data as LedgerEntry[]) ?? [];
}

// ── 算力扣费 / 退款 (consume_credits / refund_credits RPC) ──────────────────────

/** 余额不足时抛此类型，调用方据此返回 HTTP 402。 */
export class InsufficientCreditsError extends Error {
  readonly balance: number;
  readonly needed: number;
  constructor(balance: number, needed: number) {
    super("insufficient_credits");
    this.name = "InsufficientCreditsError";
    this.balance = balance;
    this.needed = needed;
  }
}

/**
 * 原子扣费：调 consume_credits RPC（行锁 + 余额校验 + 写 -amount 流水）。
 * - 余额不足 → 抛 InsufficientCreditsError（带当前余额 + 所需算力）。
 * - 传 ref 时幂等：同一 ref 重试不会重复扣（RPC 内短路）。
 * 返回扣费后的最新余额。
 */
export async function chargeCredits(
  userId: string,
  amount: number,
  reason: string,
  ref?: string,
): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const { data, error } = await supabase.rpc("consume_credits", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason,
    p_ref: ref ?? null,
  });
  if (error) {
    if (/insufficient_credits/.test(error.message)) {
      const balance = await getUserBalance(userId).catch(() => 0);
      throw new InsufficientCreditsError(balance, amount);
    }
    throw new Error("consume_credits rpc failed: " + error.message);
  }
  // RPC 返回 BIGINT（最新余额）
  return Number(Array.isArray(data) ? data[0] : data);
}

/**
 * 退款（失败回滚）：调 refund_credits RPC（+amount 流水）。
 * ref 应与扣费 ref 不同（用 `refund:<chargeRef>`），否则会命中 ledger ref 唯一约束。
 * 失败时吞掉异常（退款是尽力而为，不应再把错误抛回用户）——记录并返回 null。
 */
export async function refundCredits(
  userId: string,
  amount: number,
  reason: string,
  ref: string,
): Promise<number | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("refund_credits", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason,
    p_ref: ref,
  });
  if (error) {
    console.error("[refundCredits] rpc failed:", error.message);
    return null;
  }
  return Number(Array.isArray(data) ? data[0] : data);
}

export interface CreditResult {
  credited: boolean;
  balance: number;
}

/**
 * 幂等到账：调 credit_order RPC（行锁 + 唯一约束 → 只加一次算力）。
 * @param outTradeNo  商户订单号
 * @param providerTxn 支付宝 trade_no
 * @param amountFen   实付金额（分）— RPC 内核对必须等于订单快照
 */
export async function creditOrder(
  outTradeNo: string,
  providerTxn: string,
  amountFen: number,
): Promise<CreditResult> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("supabase not configured");
  const { data, error } = await supabase.rpc("credit_order", {
    p_out_trade_no: outTradeNo,
    p_provider_txn: providerTxn,
    p_amount_fen: amountFen,
  });
  if (error) throw new Error("credit_order rpc failed: " + error.message);
  // RPC 返回 TABLE(credited boolean, new_balance bigint) → 数组一行
  const row = Array.isArray(data) ? data[0] : data;
  return {
    credited: Boolean(row?.credited),
    balance: Number(row?.new_balance ?? 0),
  };
}
