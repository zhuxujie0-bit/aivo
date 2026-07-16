import { getPool } from "@/lib/pg";
import type { Pool } from "pg";

// ── 后台数据访问层 ───────────────────────────────────────────────────────────
//
// 只读聚合 + 列表查询（写操作复用 credits.ts 的幂等 RPC / supabase.ts 的 user 助手）。
// 全部走 self-hosted PG 连接池（getPool），仅服务端调用。
// 注意：users.credits / credit_ledger.delta|balance_after 是 BIGINT → pg 返回字符串，
// 凡参与运算或回前端的数值字段一律 Number() 归一。

export interface AdminUserRow {
  id: string;
  phone: string | null;
  nickname: string | null;
  credits: number;
  created_at: string;
  openid: string | null;
  disabled: boolean;
  isMember: boolean;
  membershipOverride: boolean | null;
}

export interface OfficialLeadRow {
  id: string;
  name: string;
  phone: string;
  company: string;
  title: string;
  industry: string;
  email: string | null;
  need: string;
  user_agent: string | null;
  referer: string | null;
  created_at: string;
}

export interface Paged<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

const USER_BASE_COLS = "u.id, u.phone, u.nickname, u.credits, u.created_at, u.openid, u.disabled";
let membershipOverrideColumn: boolean | null = null;

async function hasMembershipOverrideColumn(pool: Pool): Promise<boolean> {
  if (membershipOverrideColumn !== null) return membershipOverrideColumn;
  try {
    const { rows } = await pool.query(
      `SELECT EXISTS (
         SELECT 1
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'users'
            AND column_name = 'membership_override'
       ) AS ok`,
    );
    membershipOverrideColumn = Boolean((rows[0] as { ok?: unknown } | undefined)?.ok);
    return membershipOverrideColumn;
  } catch (err) {
    console.error("[admin-data] detect membership_override failed:", (err as Error).message);
    membershipOverrideColumn = false;
    return false;
  }
}

async function ensureMembershipOverrideColumn(pool: Pool): Promise<boolean> {
  if (await hasMembershipOverrideColumn(pool)) return true;
  try {
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS membership_override BOOLEAN`);
    membershipOverrideColumn = true;
    return true;
  } catch (err) {
    console.error("[admin-data] ensure membership_override failed:", (err as Error).message);
    membershipOverrideColumn = false;
    return false;
  }
}

function userSelect(hasOverrideColumn: boolean): string {
  const overrideExpr = hasOverrideColumn ? "u.membership_override" : "NULL::boolean";
  const paidPlanExpr = `EXISTS (
    SELECT 1
      FROM orders o JOIN credit_packages cp ON cp.id = o.package_id
     WHERE o.user_id = u.id
       AND o.status = 'paid'
       AND cp.package_type = 'plan'
  )`;
  return `
    ${USER_BASE_COLS},
    ${overrideExpr} AS membership_override,
    CASE
      WHEN ${overrideExpr} IS NOT NULL THEN ${overrideExpr}
      ELSE ${paidPlanExpr}
    END AS is_member`;
}

// credits 是 BIGINT → Number() 归一。
function mapAdminUser(r: Record<string, unknown>): AdminUserRow {
  const membershipOverride = r.membership_override;
  return {
    id: r.id as string,
    phone: (r.phone as string | null) ?? null,
    nickname: (r.nickname as string | null) ?? null,
    credits: Number(r.credits ?? 0),
    created_at: r.created_at as string,
    openid: (r.openid as string | null) ?? null,
    disabled: Boolean(r.disabled),
    isMember: Boolean(r.is_member),
    membershipOverride: typeof membershipOverride === "boolean" ? membershipOverride : null,
  };
}

/** 分页 + 搜索用户（phone / nickname / id 模糊匹配）。 */
export async function listUsers(opts: {
  page?: number;
  pageSize?: number;
  search?: string;
}): Promise<Paged<AdminUserRow>> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 20));
  const pool = getPool();
  if (!pool) return { rows: [], total: 0, page, pageSize };

  try {
    const hasOverrideColumn = await hasMembershipOverrideColumn(pool);
    const params: unknown[] = [];
    let where = "";
    const search = (opts.search ?? "").trim();
    if (search) {
      // phone / nickname 模糊；若像 UUID 也匹配 id（用 id::text 比较，避免非法 uuid 解析报错）。
      const isUuid = /^[0-9a-f-]{8,}$/i.test(search);
      params.push(`%${search}%`); // $1 : ilike pattern
      if (isUuid) {
        params.push(search); // $2 : id 精确
        where = `WHERE (u.phone ILIKE $1 OR u.nickname ILIKE $1 OR u.id::text = $2)`;
      } else {
        where = `WHERE (u.phone ILIKE $1 OR u.nickname ILIKE $1)`;
      }
    }

    const offset = (page - 1) * pageSize;
    const limParam = params.length + 1;
    const offParam = params.length + 2;
    // count(*) OVER() → 同一查询拿回过滤后的总数（与 Supabase count:"exact" 等价）。
    const sql = `
      SELECT ${userSelect(hasOverrideColumn)}, count(*) OVER() AS total_count
      FROM users u
      ${where}
      ORDER BY u.created_at DESC
      LIMIT $${limParam} OFFSET $${offParam}`;
    const { rows } = await pool.query(sql, [...params, pageSize, offset]);
    const total = rows.length > 0 ? Number((rows[0] as { total_count: unknown }).total_count) : 0;
    return {
      rows: (rows as Record<string, unknown>[]).map(mapAdminUser),
      total,
      page,
      pageSize,
    };
  } catch (err) {
    console.error("[admin-data] listUsers failed:", (err as Error).message);
    return { rows: [], total: 0, page, pageSize };
  }
}

/** 单个用户（含 disabled）。 */
export async function getAdminUser(id: string): Promise<AdminUserRow | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const hasOverrideColumn = await hasMembershipOverrideColumn(pool);
    const { rows } = await pool.query(`SELECT ${userSelect(hasOverrideColumn)} FROM users u WHERE u.id = $1`, [id]);
    return rows[0] ? mapAdminUser(rows[0]) : null;
  } catch (err) {
    console.error("[admin-data] getAdminUser failed:", (err as Error).message);
    return null;
  }
}

/** 设置用户封禁状态。返回更新后的行。 */
export async function setUserDisabled(id: string, disabled: boolean): Promise<AdminUserRow | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    await pool.query(`UPDATE users SET disabled = $1 WHERE id = $2`, [disabled, id]);
    return getAdminUser(id);
  } catch (err) {
    console.error("[admin-data] setUserDisabled failed:", (err as Error).message);
    return null;
  }
}

/** 人工设置会员状态。TRUE/FALSE 为后台覆盖；NULL 保留给未来恢复自动判断。 */
export async function setUserMembership(id: string, isMember: boolean): Promise<AdminUserRow | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const hasOverrideColumn = await ensureMembershipOverrideColumn(pool);
    if (!hasOverrideColumn) return null;
    await pool.query(`UPDATE users SET membership_override = $1 WHERE id = $2`, [isMember, id]);
    return getAdminUser(id);
  } catch (err) {
    console.error("[admin-data] setUserMembership failed:", (err as Error).message);
    return null;
  }
}

function mapOfficialLead(r: Record<string, unknown>): OfficialLeadRow {
  return {
    id: r.id as string,
    name: r.name as string,
    phone: r.phone as string,
    company: r.company as string,
    title: r.title as string,
    industry: r.industry as string,
    email: (r.email as string | null) ?? null,
    need: r.need as string,
    user_agent: (r.user_agent as string | null) ?? null,
    referer: (r.referer as string | null) ?? null,
    created_at: r.created_at as string,
  };
}

/** 官网「了解产品」线索列表（姓名 / 手机 / 公司 / 邮箱 / 需求 模糊搜索）。 */
export async function listOfficialLeads(opts: {
  page?: number;
  pageSize?: number;
  search?: string;
}): Promise<Paged<OfficialLeadRow>> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 20));
  const pool = getPool();
  if (!pool) return { rows: [], total: 0, page, pageSize };

  try {
    const params: unknown[] = [];
    let where = "";
    const search = (opts.search ?? "").trim();
    if (search) {
      params.push(`%${search}%`);
      where = `
        WHERE (
          name ILIKE $1 OR
          phone ILIKE $1 OR
          company ILIKE $1 OR
          title ILIKE $1 OR
          industry ILIKE $1 OR
          COALESCE(email, '') ILIKE $1 OR
          need ILIKE $1
        )`;
    }

    const offset = (page - 1) * pageSize;
    const limParam = params.length + 1;
    const offParam = params.length + 2;
    const sql = `
      SELECT
        id, name, phone, company, title, industry, email, need, user_agent, referer, created_at,
        count(*) OVER() AS total_count
      FROM official_leads
      ${where}
      ORDER BY created_at DESC
      LIMIT $${limParam} OFFSET $${offParam}`;
    const { rows } = await pool.query(sql, [...params, pageSize, offset]);
    const total = rows.length > 0 ? Number((rows[0] as { total_count: unknown }).total_count) : 0;
    return {
      rows: (rows as Record<string, unknown>[]).map(mapOfficialLead),
      total,
      page,
      pageSize,
    };
  } catch (err) {
    console.error("[admin-data] listOfficialLeads failed:", (err as Error).message);
    return { rows: [], total: 0, page, pageSize };
  }
}

export interface AdminOrderRow {
  id: string;
  out_trade_no: string;
  user_id: string;
  package_id: string | null;
  provider: string;
  amount_fen: number;
  credits: number;
  status: string;
  provider_txn_id: string | null;
  created_at: string;
  paid_at: string | null;
}

const ORDER_COLS =
  "id, out_trade_no, user_id, package_id, provider, amount_fen, credits, status, provider_txn_id, created_at, paid_at";

/** 某用户的订单（倒序）。 */
export async function listUserOrders(userId: string, limit = 50): Promise<AdminOrderRow[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT ${ORDER_COLS} FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return (rows as AdminOrderRow[]) ?? [];
  } catch (err) {
    console.error("[admin-data] listUserOrders failed:", (err as Error).message);
    return [];
  }
}

export interface AdminLedgerRow {
  id: string;
  user_id: string;
  delta: number;
  balance_after: number;
  reason: string;
  ref: string | null;
  created_at: string;
}

// delta / balance_after 是 BIGINT → Number() 归一。
function mapLedgerRow(r: Record<string, unknown>): AdminLedgerRow {
  return {
    id: r.id as string,
    user_id: r.user_id as string,
    delta: Number(r.delta ?? 0),
    balance_after: Number(r.balance_after ?? 0),
    reason: r.reason as string,
    ref: (r.ref as string | null) ?? null,
    created_at: r.created_at as string,
  };
}

/** 全局算力流水，支持 user/reason/date 过滤 + 分页。 */
export async function listLedger(opts: {
  page?: number;
  pageSize?: number;
  userId?: string;
  reason?: string;
  since?: string; // ISO
  until?: string; // ISO
}): Promise<Paged<AdminLedgerRow>> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 50));
  const pool = getPool();
  if (!pool) return { rows: [], total: 0, page, pageSize };

  try {
    const params: unknown[] = [];
    const conds: string[] = [];
    if (opts.userId) {
      params.push(opts.userId);
      conds.push(`user_id = $${params.length}`);
    }
    if (opts.reason) {
      params.push(`%${opts.reason}%`);
      conds.push(`reason ILIKE $${params.length}`);
    }
    if (opts.since) {
      params.push(opts.since);
      conds.push(`created_at >= $${params.length}`);
    }
    if (opts.until) {
      params.push(opts.until);
      conds.push(`created_at <= $${params.length}`);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const offset = (page - 1) * pageSize;
    const limParam = params.length + 1;
    const offParam = params.length + 2;
    const sql = `
      SELECT id, user_id, delta, balance_after, reason, ref, created_at, count(*) OVER() AS total_count
      FROM credit_ledger
      ${where}
      ORDER BY created_at DESC
      LIMIT $${limParam} OFFSET $${offParam}`;
    const { rows } = await pool.query(sql, [...params, pageSize, offset]);
    const total = rows.length > 0 ? Number((rows[0] as { total_count: unknown }).total_count) : 0;
    return { rows: (rows as Record<string, unknown>[]).map(mapLedgerRow), total, page, pageSize };
  } catch (err) {
    console.error("[admin-data] listLedger failed:", (err as Error).message);
    return { rows: [], total: 0, page, pageSize };
  }
}

// ── 全局统计 ─────────────────────────────────────────────────────────────────

export interface DashboardStats {
  totalUsers: number;
  disabledUsers: number;
  totalCreditsOutstanding: number; // sum(users.credits)
  creditsIssued: number;           // sum(positive ledger deltas)
  creditsConsumed: number;         // abs sum(negative ledger deltas)
  todayRevenueFen: number;         // sum(paid orders today)
  totalRevenueFen: number;
  pendingOrders: number;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const empty: DashboardStats = {
    totalUsers: 0, disabledUsers: 0, totalCreditsOutstanding: 0,
    creditsIssued: 0, creditsConsumed: 0, todayRevenueFen: 0,
    totalRevenueFen: 0, pendingOrders: 0,
  };
  const pool = getPool();
  if (!pool) return empty;

  try {
    const [usersCount, disabledCount, pendingCount, creditsAgg, ledgerAgg, revenueAgg] = await Promise.all([
      pool.query(`SELECT count(*)::int AS n FROM users`),
      pool.query(`SELECT count(*)::int AS n FROM users WHERE disabled = true`),
      pool.query(`SELECT count(*)::int AS n FROM orders WHERE status = 'pending'`),
      pool.query(`SELECT credits FROM users`),
      pool.query(`SELECT delta FROM credit_ledger`),
      pool.query(`SELECT amount_fen, paid_at, status FROM orders WHERE status = 'paid'`),
    ]);

    const totalCreditsOutstanding = (creditsAgg.rows as { credits?: unknown }[]).reduce(
      (s, r) => s + Number(r.credits ?? 0), 0);

    let creditsIssued = 0;
    let creditsConsumed = 0;
    for (const r of ledgerAgg.rows as { delta?: unknown }[]) {
      const d = Number(r.delta ?? 0);
      if (d > 0) creditsIssued += d;
      else creditsConsumed += -d;
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    let todayRevenueFen = 0;
    let totalRevenueFen = 0;
    for (const r of revenueAgg.rows as { amount_fen?: number; paid_at?: string | null }[]) {
      const amt = Number(r.amount_fen ?? 0);
      totalRevenueFen += amt;
      if (r.paid_at && new Date(r.paid_at) >= startOfDay) todayRevenueFen += amt;
    }

    return {
      totalUsers: usersCount.rows[0]?.n ?? 0,
      disabledUsers: disabledCount.rows[0]?.n ?? 0,
      totalCreditsOutstanding,
      creditsIssued,
      creditsConsumed,
      todayRevenueFen,
      totalRevenueFen,
      pendingOrders: pendingCount.rows[0]?.n ?? 0,
    };
  } catch (err) {
    console.error("[admin-data] getDashboardStats failed:", (err as Error).message);
    return empty;
  }
}

// ── 仪表盘时序图表 ──────────────────────────────────────────────────────────
//
// 首选路径：admin_timeseries(p_days) 函数，全部聚合在 SQL 内完成（见
// supabase/migrations/0007_admin_stats.sql / ECS baseline schema）。若该函数尚未在库里
// 建好（迁移未跑），退回一个轻量 JS 兜底——只拉聚合所需的最小列，按 Asia/Shanghai
// 自然日分桶——这样图表在迁移落地前也能渲染，落地后自动走 SQL 路径。

export interface TimeseriesPoint {
  d: string;          // MM-DD（轴标签）
  date: string;       // YYYY-MM-DD
  revenueFen: number;
  orders: number;
  signups: number;
  issued: number;
  consumed: number;
}
export interface ReasonSlice { reason: string; consumed: number }
export interface StatusSlice { status: string; count: number }
export interface TimeseriesResult {
  days: number;
  series: TimeseriesPoint[];
  byReason: ReasonSlice[];
  byStatus: StatusSlice[];
}

const CN_TZ = "Asia/Shanghai";

/** 把 ISO 时间戳折算到 Asia/Shanghai 的自然日（YYYY-MM-DD）。 */
function cnDayKey(iso: string): string {
  // en-CA 输出 YYYY-MM-DD；timeZone 让它按 UTC+8 切日。
  return new Intl.DateTimeFormat("en-CA", { timeZone: CN_TZ }).format(new Date(iso));
}

/** 仪表盘时序聚合。range 取 7 / 30 / 90（其它值夹取到 1..365）。 */
export async function getTimeseries(days: number): Promise<TimeseriesResult> {
  const clamped = Math.min(365, Math.max(1, Math.floor(days) || 30));
  const pool = getPool();
  if (!pool) return { days: clamped, series: [], byReason: [], byStatus: [] };

  // 1) 首选 SQL 函数。
  try {
    const { rows } = await pool.query(`SELECT admin_timeseries($1) AS j`, [clamped]);
    // pg 把 json/jsonb 直接解析成 JS 对象。
    const r = (rows[0]?.j ?? null) as TimeseriesResult | null;
    if (r) {
      return {
        days: r.days ?? clamped,
        series: r.series ?? [],
        byReason: r.byReason ?? [],
        byStatus: r.byStatus ?? [],
      };
    }
  } catch (err) {
    // 函数不存在以外的错误也记一笔，方便排查。
    console.warn("[admin-data] admin_timeseries unavailable, JS fallback:", (err as Error).message);
  }

  // 2) JS 兜底（仍只拉最小列；聚合逻辑与 SQL 等价）。
  return jsTimeseries(pool, clamped);
}

async function jsTimeseries(pool: Pool, days: number): Promise<TimeseriesResult> {
  // 连续日期轴（CN 自然日，含今天，往前 days-1 天），空缺补 0。
  const todayKey = cnDayKey(new Date().toISOString());
  const axis: string[] = [];
  // 用 UTC 正午基准避免 DST/边界漂移（CN 无夏令时，但保持稳健）。
  const base = new Date(`${todayKey}T12:00:00Z`);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400000);
    axis.push(d.toISOString().slice(0, 10));
  }
  const sinceIso = new Date(`${axis[0]}T00:00:00+08:00`).toISOString();

  const empty = () => ({ revenueFen: 0, orders: 0, signups: 0, issued: 0, consumed: 0 });
  const buckets = new Map<string, ReturnType<typeof empty>>();
  for (const k of axis) buckets.set(k, empty());

  try {
    const [revRes, signupRes, ledgerRes, statusRes] = await Promise.all([
      pool.query(
        `SELECT amount_fen, paid_at FROM orders WHERE status = 'paid' AND paid_at IS NOT NULL AND paid_at >= $1`,
        [sinceIso],
      ),
      pool.query(`SELECT created_at FROM users WHERE created_at >= $1`, [sinceIso]),
      pool.query(`SELECT delta, reason, created_at FROM credit_ledger WHERE created_at >= $1`, [sinceIso]),
      pool.query(`SELECT status FROM orders`),
    ]);

    for (const r of revRes.rows as { amount_fen: number; paid_at: string }[]) {
      const b = buckets.get(cnDayKey(r.paid_at));
      if (b) { b.revenueFen += Number(r.amount_fen ?? 0); b.orders += 1; }
    }
    for (const r of signupRes.rows as { created_at: string }[]) {
      const b = buckets.get(cnDayKey(r.created_at));
      if (b) b.signups += 1;
    }
    const byReason = new Map<string, number>();
    for (const r of ledgerRes.rows as { delta: unknown; reason: string; created_at: string }[]) {
      const delta = Number(r.delta ?? 0);
      const b = buckets.get(cnDayKey(r.created_at));
      if (b) {
        if (delta > 0) b.issued += delta;
        else b.consumed += -delta;
      }
      if (delta < 0) {
        const key = (r.reason ?? "").split(":")[0] || "other";
        byReason.set(key, (byReason.get(key) ?? 0) + -delta);
      }
    }
    const byStatus = new Map<string, number>();
    for (const r of statusRes.rows as { status: string }[]) {
      byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    }

    const series: TimeseriesPoint[] = axis.map((date) => {
      const b = buckets.get(date)!;
      return { d: date.slice(5), date, ...b };
    });
    return {
      days,
      series,
      byReason: [...byReason.entries()].map(([reason, consumed]) => ({ reason, consumed })).sort((a, b) => b.consumed - a.consumed),
      byStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    };
  } catch (err) {
    console.error("[admin-data] jsTimeseries failed:", (err as Error).message);
    return { days, series: axis.map((date) => ({ d: date.slice(5), date, ...empty() })), byReason: [], byStatus: [] };
  }
}

export interface TopConsumer {
  user_id: string;
  phone: string | null;
  nickname: string | null;
  consumed: number;
}

/** 消费最多的用户 TOP N（按 ledger 负 delta 汇总）。 */
export async function getTopConsumers(limit = 10): Promise<TopConsumer[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(`SELECT user_id, delta FROM credit_ledger WHERE delta < 0`);
    const byUser = new Map<string, number>();
    for (const r of rows as { user_id: string; delta: unknown }[]) {
      byUser.set(r.user_id, (byUser.get(r.user_id) ?? 0) + -Number(r.delta));
    }
    const top = [...byUser.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit);
    if (top.length === 0) return [];

    const ids = top.map(([id]) => id);
    const { rows: users } = await pool.query(
      `SELECT id, phone, nickname FROM users WHERE id = ANY($1::uuid[])`,
      [ids],
    );
    const umap = new Map(
      (users as { id: string; phone: string | null; nickname: string | null }[]).map((u) => [u.id, u]),
    );
    return top.map(([user_id, consumed]) => ({
      user_id,
      consumed,
      phone: umap.get(user_id)?.phone ?? null,
      nickname: umap.get(user_id)?.nickname ?? null,
    }));
  } catch (err) {
    console.error("[admin-data] getTopConsumers failed:", (err as Error).message);
    return [];
  }
}

// ── 套餐 / 订阅 (credit_packages) ────────────────────────────────────────────

export interface AdminPackage {
  id: string;
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
  sort: number;
  active: boolean;
  created_at: string | null;
}

const PKG_COLS = "id, title, package_type, price_fen, credits, sort, active, created_at";

export async function listAllPackages(): Promise<AdminPackage[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT ${PKG_COLS} FROM credit_packages ORDER BY package_type ASC, sort ASC`,
    );
    return (rows as AdminPackage[]) ?? [];
  } catch (err) {
    console.error("[admin-data] listAllPackages failed:", (err as Error).message);
    return [];
  }
}

export async function createPackage(input: {
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
  sort?: number;
  active?: boolean;
}): Promise<AdminPackage | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${PKG_COLS}`,
      [input.title, input.package_type, input.price_fen, input.credits, input.sort ?? 0, input.active ?? true],
    );
    return (rows[0] as AdminPackage) ?? null;
  } catch (err) {
    console.error("[admin-data] createPackage failed:", (err as Error).message);
    return null;
  }
}

export async function updatePackage(
  id: string,
  patch: Partial<Pick<AdminPackage, "title" | "price_fen" | "credits" | "sort" | "active">>,
): Promise<AdminPackage | null> {
  const pool = getPool();
  if (!pool) return null;
  // 仅更新有效字段；动态拼字段名（白名单）+ 参数化取值。
  const sets: string[] = [];
  const params: unknown[] = [];
  const push = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (typeof patch.title === "string" && patch.title.trim()) push("title", patch.title.trim());
  if (typeof patch.price_fen === "number" && patch.price_fen > 0) push("price_fen", Math.floor(patch.price_fen));
  if (typeof patch.credits === "number" && patch.credits > 0) push("credits", Math.floor(patch.credits));
  if (typeof patch.sort === "number") push("sort", Math.floor(patch.sort));
  if (typeof patch.active === "boolean") push("active", patch.active);
  if (sets.length === 0) return null;

  params.push(id);
  try {
    const { rows } = await pool.query(
      `UPDATE credit_packages SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING ${PKG_COLS}`,
      params,
    );
    return (rows[0] as AdminPackage) ?? null;
  } catch (err) {
    console.error("[admin-data] updatePackage failed:", (err as Error).message);
    return null;
  }
}

export interface PlanOrderRow extends AdminOrderRow {
  package_title: string | null;
}

/** plan（订阅）订单列表 —— join 套餐拿标题，只取 package_type='plan' 的订单。 */
export async function listPlanOrders(limit = 100): Promise<PlanOrderRow[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    // 先取所有 plan 套餐 id。
    const { rows: planPkgs } = await pool.query(
      `SELECT id, title FROM credit_packages WHERE package_type = 'plan'`,
    );
    const planIds = (planPkgs as { id: string }[]).map((p) => p.id);
    if (planIds.length === 0) return [];
    const titleMap = new Map((planPkgs as { id: string; title: string }[]).map((p) => [p.id, p.title]));

    const { rows } = await pool.query(
      `SELECT ${ORDER_COLS} FROM orders WHERE package_id = ANY($1::uuid[]) ORDER BY created_at DESC LIMIT $2`,
      [planIds, limit],
    );
    return (rows as AdminOrderRow[]).map((o) => ({
      ...o,
      package_title: o.package_id ? titleMap.get(o.package_id) ?? null : null,
    }));
  } catch (err) {
    console.error("[admin-data] listPlanOrders failed:", (err as Error).message);
    return [];
  }
}
