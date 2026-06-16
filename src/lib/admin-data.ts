import { getSupabase } from "@/lib/supabase";

// ── 后台数据访问层 ───────────────────────────────────────────────────────────
//
// 只读聚合 + 列表查询（写操作复用 credits.ts 的幂等 RPC / supabase.ts 的 user 助手）。
// 全部走 service-role client（getSupabase），仅服务端调用。

export interface AdminUserRow {
  id: string;
  phone: string | null;
  nickname: string | null;
  credits: number;
  created_at: string;
  openid: string | null;
  disabled: boolean;
}

export interface Paged<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

const USER_COLS = "id, phone, nickname, credits, created_at, openid, disabled";

/** 分页 + 搜索用户（phone / nickname / id 模糊匹配）。 */
export async function listUsers(opts: {
  page?: number;
  pageSize?: number;
  search?: string;
}): Promise<Paged<AdminUserRow>> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 20));
  const supabase = getSupabase();
  if (!supabase) return { rows: [], total: 0, page, pageSize };

  let query = supabase.from("users").select(USER_COLS, { count: "exact" });
  const search = (opts.search ?? "").trim();
  if (search) {
    // phone / nickname 模糊；若像 UUID 也匹配 id。
    const isUuid = /^[0-9a-f-]{8,}$/i.test(search);
    if (isUuid) {
      query = query.or(`phone.ilike.%${search}%,nickname.ilike.%${search}%,id.eq.${search}`);
    } else {
      query = query.or(`phone.ilike.%${search}%,nickname.ilike.%${search}%`);
    }
  }

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) {
    console.error("[admin-data] listUsers failed:", error.message);
    return { rows: [], total: 0, page, pageSize };
  }
  return {
    rows: (data as AdminUserRow[]) ?? [],
    total: count ?? 0,
    page,
    pageSize,
  };
}

/** 单个用户（含 disabled）。 */
export async function getAdminUser(id: string): Promise<AdminUserRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .select(USER_COLS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[admin-data] getAdminUser failed:", error.message);
    return null;
  }
  return (data as AdminUserRow) ?? null;
}

/** 设置用户封禁状态。返回更新后的行。 */
export async function setUserDisabled(id: string, disabled: boolean): Promise<AdminUserRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .update({ disabled })
    .eq("id", id)
    .select(USER_COLS)
    .single();
  if (error) {
    console.error("[admin-data] setUserDisabled failed:", error.message);
    return null;
  }
  return (data as AdminUserRow) ?? null;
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

/** 某用户的订单（倒序）。 */
export async function listUserOrders(userId: string, limit = 50): Promise<AdminOrderRow[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("orders")
    .select("id, out_trade_no, user_id, package_id, provider, amount_fen, credits, status, provider_txn_id, created_at, paid_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[admin-data] listUserOrders failed:", error.message);
    return [];
  }
  return (data as AdminOrderRow[]) ?? [];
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
  const supabase = getSupabase();
  if (!supabase) return { rows: [], total: 0, page, pageSize };

  let query = supabase
    .from("credit_ledger")
    .select("id, user_id, delta, balance_after, reason, ref, created_at", { count: "exact" });
  if (opts.userId) query = query.eq("user_id", opts.userId);
  if (opts.reason) query = query.ilike("reason", `%${opts.reason}%`);
  if (opts.since) query = query.gte("created_at", opts.since);
  if (opts.until) query = query.lte("created_at", opts.until);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) {
    console.error("[admin-data] listLedger failed:", error.message);
    return { rows: [], total: 0, page, pageSize };
  }
  return { rows: (data as AdminLedgerRow[]) ?? [], total: count ?? 0, page, pageSize };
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
  const supabase = getSupabase();
  if (!supabase) return empty;

  const [usersCount, disabledCount, pendingCount, creditsAgg, ledgerAgg, revenueAgg] = await Promise.all([
    supabase.from("users").select("id", { count: "exact", head: true }),
    supabase.from("users").select("id", { count: "exact", head: true }).eq("disabled", true),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("users").select("credits"),
    supabase.from("credit_ledger").select("delta"),
    supabase.from("orders").select("amount_fen, paid_at, status").eq("status", "paid"),
  ]);

  const totalCreditsOutstanding = (creditsAgg.data ?? []).reduce(
    (s: number, r: { credits?: number }) => s + Number(r.credits ?? 0), 0);

  let creditsIssued = 0;
  let creditsConsumed = 0;
  for (const r of (ledgerAgg.data ?? []) as { delta?: number }[]) {
    const d = Number(r.delta ?? 0);
    if (d > 0) creditsIssued += d;
    else creditsConsumed += -d;
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  let todayRevenueFen = 0;
  let totalRevenueFen = 0;
  for (const r of (revenueAgg.data ?? []) as { amount_fen?: number; paid_at?: string | null }[]) {
    const amt = Number(r.amount_fen ?? 0);
    totalRevenueFen += amt;
    if (r.paid_at && new Date(r.paid_at) >= startOfDay) todayRevenueFen += amt;
  }

  return {
    totalUsers: usersCount.count ?? 0,
    disabledUsers: disabledCount.count ?? 0,
    totalCreditsOutstanding,
    creditsIssued,
    creditsConsumed,
    todayRevenueFen,
    totalRevenueFen,
    pendingOrders: pendingCount.count ?? 0,
  };
}

// ── 仪表盘时序图表 ──────────────────────────────────────────────────────────
//
// 首选路径：admin_timeseries(p_days) RPC，全部聚合在 SQL 内完成（见
// supabase/migrations/0007_admin_stats.sql）。若该函数尚未在库里建好（迁移未跑），
// 退回一个轻量 JS 兜底——只拉聚合所需的最小列，按 Asia/Shanghai 自然日分桶——
// 这样图表在迁移落地前也能渲染，落地后自动走 SQL 路径。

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
  const supabase = getSupabase();
  if (!supabase) return { days: clamped, series: [], byReason: [], byStatus: [] };

  // 1) 首选 SQL RPC。
  const rpc = await supabase.rpc("admin_timeseries", { p_days: clamped });
  if (!rpc.error && rpc.data) {
    const r = rpc.data as TimeseriesResult;
    return {
      days: r.days ?? clamped,
      series: r.series ?? [],
      byReason: r.byReason ?? [],
      byStatus: r.byStatus ?? [],
    };
  }
  // RPC 不存在以外的错误也记一笔，方便排查。
  if (rpc.error) console.warn("[admin-data] admin_timeseries RPC unavailable, JS fallback:", rpc.error.message);

  // 2) JS 兜底（仍只拉最小列；聚合逻辑与 SQL 等价）。
  return jsTimeseries(supabase, clamped);
}

type SB = NonNullable<ReturnType<typeof getSupabase>>;

async function jsTimeseries(supabase: SB, days: number): Promise<TimeseriesResult> {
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

  const [revRes, signupRes, ledgerRes, statusRes] = await Promise.all([
    supabase.from("orders").select("amount_fen, paid_at").eq("status", "paid").not("paid_at", "is", null).gte("paid_at", sinceIso),
    supabase.from("users").select("created_at").gte("created_at", sinceIso),
    supabase.from("credit_ledger").select("delta, reason, created_at").gte("created_at", sinceIso),
    supabase.from("orders").select("status"),
  ]);

  for (const r of (revRes.data ?? []) as { amount_fen: number; paid_at: string }[]) {
    const b = buckets.get(cnDayKey(r.paid_at));
    if (b) { b.revenueFen += Number(r.amount_fen ?? 0); b.orders += 1; }
  }
  for (const r of (signupRes.data ?? []) as { created_at: string }[]) {
    const b = buckets.get(cnDayKey(r.created_at));
    if (b) b.signups += 1;
  }
  const byReason = new Map<string, number>();
  for (const r of (ledgerRes.data ?? []) as { delta: number; reason: string; created_at: string }[]) {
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
  for (const r of (statusRes.data ?? []) as { status: string }[]) {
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
}

export interface TopConsumer {
  user_id: string;
  phone: string | null;
  nickname: string | null;
  consumed: number;
}

/** 消费最多的用户 TOP N（按 ledger 负 delta 汇总）。 */
export async function getTopConsumers(limit = 10): Promise<TopConsumer[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("credit_ledger")
    .select("user_id, delta")
    .lt("delta", 0);
  if (error) {
    console.error("[admin-data] getTopConsumers failed:", error.message);
    return [];
  }
  const byUser = new Map<string, number>();
  for (const r of (data as { user_id: string; delta: number }[]) ?? []) {
    byUser.set(r.user_id, (byUser.get(r.user_id) ?? 0) + -Number(r.delta));
  }
  const top = [...byUser.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
  if (top.length === 0) return [];

  const ids = top.map(([id]) => id);
  const { data: users } = await supabase
    .from("users")
    .select("id, phone, nickname")
    .in("id", ids);
  const umap = new Map((users ?? []).map((u: { id: string; phone: string | null; nickname: string | null }) => [u.id, u]));
  return top.map(([user_id, consumed]) => ({
    user_id,
    consumed,
    phone: umap.get(user_id)?.phone ?? null,
    nickname: umap.get(user_id)?.nickname ?? null,
  }));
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
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("credit_packages")
    .select(PKG_COLS)
    .order("package_type", { ascending: true })
    .order("sort", { ascending: true });
  if (error) {
    console.error("[admin-data] listAllPackages failed:", error.message);
    return [];
  }
  return (data as AdminPackage[]) ?? [];
}

export async function createPackage(input: {
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
  sort?: number;
  active?: boolean;
}): Promise<AdminPackage | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("credit_packages")
    .insert({
      title: input.title,
      package_type: input.package_type,
      price_fen: input.price_fen,
      credits: input.credits,
      sort: input.sort ?? 0,
      active: input.active ?? true,
    })
    .select(PKG_COLS)
    .single();
  if (error) {
    console.error("[admin-data] createPackage failed:", error.message);
    return null;
  }
  return (data as AdminPackage) ?? null;
}

export async function updatePackage(
  id: string,
  patch: Partial<Pick<AdminPackage, "title" | "price_fen" | "credits" | "sort" | "active">>,
): Promise<AdminPackage | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const clean: Record<string, unknown> = {};
  if (typeof patch.title === "string" && patch.title.trim()) clean.title = patch.title.trim();
  if (typeof patch.price_fen === "number" && patch.price_fen > 0) clean.price_fen = Math.floor(patch.price_fen);
  if (typeof patch.credits === "number" && patch.credits > 0) clean.credits = Math.floor(patch.credits);
  if (typeof patch.sort === "number") clean.sort = Math.floor(patch.sort);
  if (typeof patch.active === "boolean") clean.active = patch.active;
  if (Object.keys(clean).length === 0) return null;

  const { data, error } = await supabase
    .from("credit_packages")
    .update(clean)
    .eq("id", id)
    .select(PKG_COLS)
    .single();
  if (error) {
    console.error("[admin-data] updatePackage failed:", error.message);
    return null;
  }
  return (data as AdminPackage) ?? null;
}

export interface PlanOrderRow extends AdminOrderRow {
  package_title: string | null;
}

/** plan（订阅）订单列表 —— join 套餐拿标题，只取 package_type='plan' 的订单。 */
export async function listPlanOrders(limit = 100): Promise<PlanOrderRow[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  // 先取所有 plan 套餐 id。
  const { data: planPkgs } = await supabase
    .from("credit_packages")
    .select("id, title")
    .eq("package_type", "plan");
  const planIds = (planPkgs ?? []).map((p: { id: string }) => p.id);
  if (planIds.length === 0) return [];
  const titleMap = new Map((planPkgs ?? []).map((p: { id: string; title: string }) => [p.id, p.title]));

  const { data, error } = await supabase
    .from("orders")
    .select("id, out_trade_no, user_id, package_id, provider, amount_fen, credits, status, provider_txn_id, created_at, paid_at")
    .in("package_id", planIds)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[admin-data] listPlanOrders failed:", error.message);
    return [];
  }
  return ((data as AdminOrderRow[]) ?? []).map((o) => ({
    ...o,
    package_title: o.package_id ? titleMap.get(o.package_id) ?? null : null,
  }));
}
