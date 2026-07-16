// 算力充值 — 订单 + 套餐 + 幂等到账数据访问层。
// 复用 src/lib/pg.ts 的 getPool()（self-hosted PG 连接池），不另建 client。
import { randomBytes } from "crypto";
import { getPool } from "@/lib/pg";

export interface CreditPackage {
  id: string;
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
  sort: number;
  active: boolean;
  enterprise_plan_code: "flagship_12800" | "custom_29800" | null;
  enterprise_member_limit: number | null;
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
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  const { rows } = await pool.query(
    `SELECT * FROM credit_packages WHERE id = $1 AND active = true`,
    [packageId],
  );
  return (rows[0] as CreditPackage) ?? null;
}

export async function listPackages(packageType?: CreditPackage["package_type"]): Promise<CreditPackage[]> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  try {
    let sql = `SELECT * FROM credit_packages WHERE active = true`;
    const params: unknown[] = [];
    if (packageType) {
      params.push(packageType);
      sql += ` AND package_type = $${params.length}`;
    }
    sql += ` ORDER BY sort ASC`;
    const { rows } = await pool.query(sql, params);
    return (rows as CreditPackage[]) ?? [];
  } catch (err) {
    // 降级：package_type 列还没建（0003 迁移未跑）时，filtered 查询会报 42703。
    // 此时全部套餐都视为 topup —— topup/未指定返回全部（充值仍可用）；plan 返回空。
    const message = (err as Error).message;
    if (/package_type/.test(message) && packageType !== "plan") {
      try {
        const { rows } = await pool.query(
          `SELECT * FROM credit_packages WHERE active = true ORDER BY sort ASC`,
        );
        return (rows as CreditPackage[]) ?? [];
      } catch {
        return [];
      }
    }
    return [];
  }
}

// 建订单（pending），金额/算力以套餐快照为准。expires +10min。
export async function createOrder(
  userId: string,
  pkg: CreditPackage,
  outTradeNo: string,
  provider: "alipay" | "wechat" = "alipay",
): Promise<Order> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  try {
    const { rows } = await pool.query(
      `INSERT INTO orders (out_trade_no, user_id, package_id, provider, amount_fen, credits, status, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
       RETURNING *`,
      [outTradeNo, userId, pkg.id, provider, pkg.price_fen, pkg.credits, expiresAt],
    );
    if (!rows[0]) throw new Error("createOrder failed: no row");
    return rows[0] as Order;
  } catch (err) {
    throw new Error("createOrder failed: " + (err as Error).message);
  }
}

export async function setOrderQrContent(orderId: string, qrContent: string): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  await pool.query(`UPDATE orders SET qr_content = $1 WHERE id = $2`, [qrContent, orderId]);
}

export async function markOrderFailed(orderId: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`UPDATE orders SET status = 'failed' WHERE id = $1`, [orderId]);
  } catch (err) {
    console.error("[credits] markOrderFailed failed:", (err as Error).message);
  }
}

export async function markOrderExpired(orderId: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`UPDATE orders SET status = 'expired' WHERE id = $1`, [orderId]);
  } catch (err) {
    console.error("[credits] markOrderExpired failed:", (err as Error).message);
  }
}

export async function getOrderById(orderId: string): Promise<Order | null> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  const { rows } = await pool.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
  return (rows[0] as Order) ?? null;
}

export async function getOrderByOutTradeNo(outTradeNo: string): Promise<Order | null> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  const { rows } = await pool.query(
    `SELECT * FROM orders WHERE out_trade_no = $1`,
    [outTradeNo],
  );
  return (rows[0] as Order) ?? null;
}

export async function getUserBalance(userId: string): Promise<number> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  const { rows } = await pool.query(`SELECT credits FROM users WHERE id = $1`, [userId]);
  // credits 是 BIGINT → pg 返回字符串，Number() 归一。
  return Number((rows[0] as { credits?: unknown } | undefined)?.credits ?? 0);
}

// 该用户近 30min 内仍 pending 的订单（≤10 条）。用于轮询时主动扫单兜底：
// 用户可能开多个订单、实付的不一定是前端正在轮询的那一个。
export async function listPendingOrders(userId: string): Promise<Order[]> {
  const pool = getPool();
  if (!pool) return [];
  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  try {
    const { rows } = await pool.query(
      `SELECT * FROM orders
       WHERE user_id = $1 AND status = 'pending' AND created_at >= $2
       ORDER BY created_at DESC LIMIT 10`,
      [userId, since],
    );
    return (rows as Order[]) ?? [];
  } catch (err) {
    console.error("[credits] listPendingOrders failed:", (err as Error).message);
    return [];
  }
}

// ── 限购（每位用户仅可购买一次）的套餐标题 ──
// 这些算力包是一次性权益，购买并支付成功后不可再次购买。
export const BUY_ONCE_PACK_TITLES = new Set<string>(["标准包", "专业包"]);

// 该用户对指定套餐是否已有「已支付」订单（限购校验用）。
export async function hasPaidOrderForPackage(userId: string, packageId: string): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  try {
    const { rows } = await pool.query(
      `SELECT 1 FROM orders WHERE user_id = $1 AND package_id = $2 AND status = 'paid' LIMIT 1`,
      [userId, packageId],
    );
    return rows.length > 0;
  } catch (err) {
    console.error("[credits] hasPaidOrderForPackage failed:", (err as Error).message);
    return false;
  }
}

// 该用户「已支付」过的套餐标题集合（前端据此对限购套餐显示「已购买」并禁用）。
export async function listPaidPackageTitles(userId: string): Promise<string[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT DISTINCT cp.title
         FROM orders o JOIN credit_packages cp ON cp.id = o.package_id
        WHERE o.user_id = $1 AND o.status = 'paid'`,
      [userId],
    );
    return (rows as { title: string }[]).map((r) => r.title);
  } catch (err) {
    console.error("[credits] listPaidPackageTitles failed:", (err as Error).message);
    return [];
  }
}

// 该用户是否购买过任意「订阅套餐」(package_type='plan')，或被后台人工设置会员状态。
// 水印判定用：从未付费 / 仅买过充值算力包(topup)的用户 = 免费档 → 导出时打 AIVO 水印；
// 买过任意订阅套餐(个人/企业) / 后台设为会员的用户 → 不打水印。DB 异常时返回 false(即按免费档处理，
// 宁可多打水印也不放过应打的，符合水印的商业目的)。
export async function userHasPaidPlan(userId: string | null): Promise<boolean> {
  const pool = getPool();
  if (!pool || !userId) return false;
  try {
    const { rows } = await pool.query(
      `SELECT membership_override FROM users WHERE id = $1 LIMIT 1`,
      [userId],
    );
    const override = (rows[0] as { membership_override?: unknown } | undefined)?.membership_override;
    if (override !== null && override !== undefined) return Boolean(override);
  } catch (err) {
    if (!/membership_override/.test((err as Error).message)) {
      console.error("[credits] membership override check failed:", (err as Error).message);
    }
  }
  try {
    const { rows } = await pool.query(
      `SELECT 1 FROM (
         SELECT 1
           FROM orders o JOIN credit_packages cp ON cp.id = o.package_id
          WHERE o.user_id = $1 AND o.status = 'paid' AND cp.package_type = 'plan'
         UNION ALL
         SELECT 1
           FROM enterprise_members m JOIN enterprise_organizations e ON e.id = m.organization_id
          WHERE m.user_id = $1 AND m.status = 'active'
            AND e.subscription_status = 'active' AND e.expires_at > now()
       ) paid
        LIMIT 1`,
      [userId],
    );
    return rows.length > 0;
  } catch (err) {
    console.error("[credits] userHasPaidPlan failed:", (err as Error).message);
    return false;
  }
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
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT id, delta, balance_after, reason, created_at FROM credit_ledger
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    // delta / balance_after 是 BIGINT → pg 返回字符串，逐行归一。
    return (rows as Record<string, unknown>[]).map((r) => ({
      id: r.id as string,
      delta: Number(r.delta ?? 0),
      balance_after: Number(r.balance_after ?? 0),
      reason: r.reason as string,
      created_at: r.created_at as string,
    }));
  } catch (err) {
    console.error("[credits] listCreditLedger failed:", (err as Error).message);
    return [];
  }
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
 * 原子扣费：调 consume_credits 函数（行锁 + 余额校验 + 写 -amount 流水）。
 * - 余额不足 → 抛 InsufficientCreditsError（带当前余额 + 所需算力）。
 * - 传 ref 时幂等：同一 ref 重试不会重复扣（函数内短路）。
 * 返回扣费后的最新余额。
 */
export async function chargeCredits(
  userId: string,
  amount: number,
  reason: string,
  ref?: string,
): Promise<number> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  try {
    const { rows } = await pool.query(
      `SELECT consume_credits($1, $2, $3, $4) AS bal`,
      [userId, amount, reason, ref ?? null],
    );
    // 函数返回 BIGINT（最新余额）→ pg 给字符串，Number() 归一。
    return Number(rows[0].bal);
  } catch (err) {
    const message = (err as Error).message;
    // pg 把 RAISE EXCEPTION 文案放在 err.message → 据此识别余额不足。
    if (/insufficient_credits/.test(message)) {
      const balance = await getUserBalance(userId).catch(() => 0);
      throw new InsufficientCreditsError(balance, amount);
    }
    throw new Error("consume_credits rpc failed: " + message);
  }
}

/**
 * 退款（失败回滚）：调 refund_credits 函数（+amount 流水）。
 * ref 应与扣费 ref 不同（用 `refund:<chargeRef>`），否则会命中 ledger ref 唯一约束。
 * 失败时吞掉异常（退款是尽力而为，不应再把错误抛回用户）——记录并返回 null。
 */
export async function refundCredits(
  userId: string,
  amount: number,
  reason: string,
  ref: string,
): Promise<number | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT refund_credits($1, $2, $3, $4) AS bal`,
      [userId, amount, reason, ref],
    );
    return Number(rows[0].bal);
  } catch (err) {
    console.error("[refundCredits] rpc failed:", (err as Error).message);
    return null;
  }
}

export interface CreditResult {
  credited: boolean;
  balance: number;
  creditSource?: "enterprise" | "personal";
  organizationId?: string | null;
}

async function settleFlagshipEnterpriseOrder(outTradeNo: string): Promise<CreditResult | null> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT o.*, cp.enterprise_plan_code, cp.enterprise_member_limit
         FROM orders o JOIN credit_packages cp ON cp.id = o.package_id
        WHERE o.out_trade_no = $1 AND o.status = 'paid' FOR UPDATE OF o`,
      [outTradeNo],
    );
    const order = rows[0];
    if (!order || order.enterprise_plan_code !== "flagship_12800") {
      await client.query("COMMIT");
      return null;
    }
    const prior = await client.query(
      `SELECT organization_id, balance_after FROM enterprise_credit_ledger
        WHERE order_id = $1 AND reason = 'plan-purchase' LIMIT 1`, [order.id],
    );
    if (prior.rows[0]) {
      await client.query("COMMIT");
      return { credited: false, balance: Number(prior.rows[0].balance_after), creditSource: "enterprise", organizationId: String(prior.rows[0].organization_id) };
    }
    const user = await client.query(`SELECT credits FROM users WHERE id = $1 FOR UPDATE`, [order.user_id]);
    if (Number(user.rows[0]?.credits ?? 0) < Number(order.credits)) throw new Error("enterprise_transfer_balance_missing");
    const org = await client.query(
      `INSERT INTO enterprise_organizations
         (owner_user_id, name, plan_code, member_limit, shared_credits, subscription_status, subscription_order_id, starts_at, expires_at)
       VALUES ($1, '旗舰团队', 'flagship_12800', 20, $2, 'active', $3, now(), now() + interval '1 year')
       ON CONFLICT (owner_user_id) DO UPDATE SET
         member_limit = 20, shared_credits = enterprise_organizations.shared_credits + EXCLUDED.shared_credits,
         subscription_status = 'active', subscription_order_id = EXCLUDED.subscription_order_id,
         expires_at = GREATEST(enterprise_organizations.expires_at, now()) + interval '1 year', updated_at = now()
       WHERE enterprise_organizations.plan_code = 'flagship_12800'
       RETURNING id, shared_credits`,
      [order.user_id, order.credits, order.id],
    );
    if (!org.rows[0]) throw new Error("existing_custom_enterprise_cannot_downgrade");
    const organizationId = String(org.rows[0].id);
    const balance = Number(org.rows[0].shared_credits);
    const updated = await client.query(
      `UPDATE users SET credits = credits - $1 WHERE id = $2 RETURNING credits`, [order.credits, order.user_id],
    );
    await client.query(
      `INSERT INTO credit_ledger (user_id, delta, balance_after, reason, order_id, ref)
       VALUES ($1, $2, $3, 'enterprise-transfer', $4, $5)`,
      [order.user_id, -Number(order.credits), Number(updated.rows[0].credits), order.id, `enterprise-transfer:${order.id}`],
    );
    await client.query(
      `INSERT INTO enterprise_members (organization_id, user_id, role, status)
       VALUES ($1, $2, 'owner', 'active')
       ON CONFLICT (organization_id, user_id) DO UPDATE SET role = 'owner', status = 'active', removed_at = NULL`,
      [organizationId, order.user_id],
    );
    await client.query(
      `INSERT INTO enterprise_credit_ledger (organization_id, actor_user_id, delta, balance_after, reason, order_id, ref)
       VALUES ($1, $2, $3, $4, 'plan-purchase', $5, $6)`,
      [organizationId, order.user_id, order.credits, balance, order.id, `enterprise-order:${order.id}`],
    );
    await client.query("COMMIT");
    return { credited: true, balance, creditSource: "enterprise", organizationId };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

/**
 * 幂等到账：调 credit_order 函数（行锁 + 唯一约束 → 只加一次算力）。
 * @param outTradeNo  商户订单号
 * @param providerTxn 支付宝 trade_no
 * @param amountFen   实付金额（分）— 函数内核对必须等于订单快照
 */
export async function creditOrder(
  outTradeNo: string,
  providerTxn: string,
  amountFen: number,
): Promise<CreditResult> {
  const pool = getPool();
  if (!pool) throw new Error("supabase not configured");
  try {
    const { rows } = await pool.query(
      `SELECT * FROM credit_order($1, $2, $3)`,
      [outTradeNo, providerTxn, amountFen],
    );
    // 函数返回 TABLE(credited boolean, new_balance bigint) → 一行。
    const row = rows[0] as { credited?: unknown; new_balance?: unknown } | undefined;
    const personalResult: CreditResult = {
      credited: Boolean(row?.credited),
      balance: Number(row?.new_balance ?? 0),
    };
    return (await settleFlagshipEnterpriseOrder(outTradeNo)) ?? personalResult;
  } catch (err) {
    throw new Error("credit_order rpc failed: " + (err as Error).message);
  }
}
