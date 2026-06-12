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
      provider: "alipay",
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
