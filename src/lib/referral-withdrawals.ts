import { getPool } from "@/lib/pg";
import type { Pool, PoolClient } from "pg";

export type PayoutMethod = "alipay" | "bank";
export type WithdrawalStatus = "pending" | "paid" | "rejected";

type Queryable = Pool | PoolClient;

export interface PayoutProfile {
  payoutMethod: PayoutMethod;
  accountName: string;
  alipayAccount: string;
  bankName: string;
  bankCardNo: string;
}

export interface CashSummary {
  cashPendingFen: number;
  cashAvailableFen: number;
  cashTotalFen: number;
  lockedFen: number;
}

export interface WithdrawalRequestRow {
  id: string;
  user_id: string;
  amount_fen: number;
  payout_method: PayoutMethod;
  account_name: string;
  alipay_account: string | null;
  bank_name: string | null;
  bank_card_no: string | null;
  status: WithdrawalStatus;
  admin_note: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminWithdrawalRow extends WithdrawalRequestRow {
  user_phone: string | null;
  user_nickname: string | null;
}

export interface WithdrawalQueueSummary {
  totalCount: number;
  totalAmountFen: number;
  pendingCount: number;
  pendingAmountFen: number;
  paidCount: number;
  paidAmountFen: number;
  rejectedCount: number;
  rejectedAmountFen: number;
  alipayCount: number;
  bankCount: number;
}

export interface Paged<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface WithdrawalQueueResult extends Paged<AdminWithdrawalRow> {
  summary: WithdrawalQueueSummary;
}

export interface WithdrawalActionResult {
  ok: boolean;
  request: WithdrawalRequestRow | null;
}

export const MIN_WITHDRAWAL_FEN = 10_000;

type CommissionRow = {
  id: string;
  commission_fen: number;
  allocated_fen?: number;
};

type CommissionAllocation = {
  commissionId: string;
  amountFen: number;
};

function q(db?: Queryable | null): Queryable | null {
  return db ?? getPool();
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function mapProfile(row: Record<string, unknown> | undefined): PayoutProfile | null {
  if (!row) return null;
  return {
    payoutMethod: (row.payout_method as PayoutMethod) ?? "alipay",
    accountName: str(row.account_name),
    alipayAccount: str(row.alipay_account),
    bankName: str(row.bank_name),
    bankCardNo: str(row.bank_card_no),
  };
}

function mapRequest(row: Record<string, unknown> | undefined): WithdrawalRequestRow | null {
  if (!row) return null;
  return {
    id: row.id as string,
    user_id: row.user_id as string,
    amount_fen: Number(row.amount_fen ?? 0),
    payout_method: row.payout_method as PayoutMethod,
    account_name: str(row.account_name),
    alipay_account: (row.alipay_account as string | null) ?? null,
    bank_name: (row.bank_name as string | null) ?? null,
    bank_card_no: (row.bank_card_no as string | null) ?? null,
    status: row.status as WithdrawalStatus,
    admin_note: (row.admin_note as string | null) ?? null,
    processed_at: (row.processed_at as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

export function normalizePayoutProfile(input: Partial<PayoutProfile>): PayoutProfile {
  return {
    payoutMethod: input.payoutMethod === "bank" ? "bank" : "alipay",
    accountName: str(input.accountName),
    alipayAccount: str(input.alipayAccount),
    bankName: str(input.bankName),
    bankCardNo: str(input.bankCardNo).replace(/\s+/g, ""),
  };
}

export function validatePayoutProfile(input: Partial<PayoutProfile>): { ok: true; profile: PayoutProfile } | { ok: false; error: string } {
  const profile = normalizePayoutProfile(input);
  if (!profile.accountName) return { ok: false, error: "请填写收款人姓名" };
  if (profile.payoutMethod === "alipay") {
    if (!profile.alipayAccount) return { ok: false, error: "请填写支付宝账号" };
  } else {
    if (!profile.bankName || !profile.bankCardNo) {
      return { ok: false, error: "请填写银行卡开户行和卡号" };
    }
  }
  return { ok: true, profile };
}

export async function getUserPayoutProfile(userId: string, db?: Queryable | null): Promise<PayoutProfile | null> {
  const pool = q(db);
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT payout_method, account_name, alipay_account, bank_name, bank_card_no
         FROM user_payout_profiles
        WHERE user_id = $1`,
      [userId],
    );
    return mapProfile(rows[0]);
  } catch (err) {
    console.error("[referral-withdrawals] getUserPayoutProfile failed:", (err as Error).message);
    return null;
  }
}

export async function saveUserPayoutProfile(userId: string, profile: PayoutProfile, db?: Queryable | null): Promise<PayoutProfile | null> {
  const pool = q(db);
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO user_payout_profiles (
         user_id, payout_method, account_name, alipay_account, bank_name, bank_card_no
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         payout_method = EXCLUDED.payout_method,
         account_name = EXCLUDED.account_name,
         alipay_account = EXCLUDED.alipay_account,
         bank_name = EXCLUDED.bank_name,
         bank_card_no = EXCLUDED.bank_card_no,
         updated_at = now()
       RETURNING payout_method, account_name, alipay_account, bank_name, bank_card_no`,
      [
        userId,
        profile.payoutMethod,
        profile.accountName,
        profile.payoutMethod === "alipay" ? profile.alipayAccount : null,
        profile.payoutMethod === "bank" ? profile.bankName : null,
        profile.payoutMethod === "bank" ? profile.bankCardNo : null,
      ],
    );
    return mapProfile(rows[0]);
  } catch (err) {
    console.error("[referral-withdrawals] saveUserPayoutProfile failed:", (err as Error).message);
    return null;
  }
}

export async function getReferralCashSummary(userId: string, db?: Queryable | null): Promise<CashSummary> {
  const pool = q(db);
  if (!pool) {
    return { cashPendingFen: 0, cashAvailableFen: 0, cashTotalFen: 0, lockedFen: 0 };
  }
  try {
    const { rows } = await pool.query(
      `SELECT
         COALESCE((
           SELECT SUM(CASE WHEN status = 'pending' AND available_at > now() THEN commission_fen ELSE 0 END)
             FROM referral_commissions
            WHERE inviter_id = $1
         ), 0)::bigint AS pending_fen,
         COALESCE((
           SELECT SUM(CASE WHEN status = 'available' THEN commission_fen ELSE 0 END)
             FROM referral_commissions
            WHERE inviter_id = $1
         ), 0)::bigint AS available_base_fen,
         COALESCE((
           SELECT SUM(CASE WHEN status = 'withdrawn' THEN commission_fen ELSE 0 END)
             FROM referral_commissions
            WHERE inviter_id = $1
         ), 0)::bigint AS withdrawn_fen,
         COALESCE((
           SELECT SUM(CASE WHEN status <> 'cancelled' THEN commission_fen ELSE 0 END)
             FROM referral_commissions
            WHERE inviter_id = $1
         ), 0)::bigint AS total_fen,
         COALESCE((
           SELECT SUM(amount_fen)
             FROM referral_withdrawal_requests
            WHERE user_id = $1
              AND status = 'pending'
         ), 0)::bigint AS pending_request_fen,
         COALESCE((
           SELECT SUM(amount_fen)
             FROM referral_withdrawal_requests
            WHERE user_id = $1
              AND status = 'paid'
         ), 0)::bigint AS paid_request_fen`,
      [userId],
    );
    const pendingFen = Number((rows[0] as { pending_fen?: unknown } | undefined)?.pending_fen ?? 0);
    const availableBaseFen = Number((rows[0] as { available_base_fen?: unknown } | undefined)?.available_base_fen ?? 0);
    const withdrawnFen = Number((rows[0] as { withdrawn_fen?: unknown } | undefined)?.withdrawn_fen ?? 0);
    const totalFen = Number((rows[0] as { total_fen?: unknown } | undefined)?.total_fen ?? 0);
    const pendingRequestFen = Number((rows[0] as { pending_request_fen?: unknown } | undefined)?.pending_request_fen ?? 0);
    const paidRequestFen = Number((rows[0] as { paid_request_fen?: unknown } | undefined)?.paid_request_fen ?? 0);
    const encumberedFen = pendingRequestFen + paidRequestFen;
    const cashAvailableFen = Math.max(0, availableBaseFen - Math.max(0, encumberedFen - withdrawnFen));
    return {
      cashPendingFen: pendingFen,
      cashAvailableFen,
      cashTotalFen: totalFen,
      lockedFen: pendingRequestFen,
    };
  } catch (err) {
    console.error("[referral-withdrawals] getReferralCashSummary failed:", (err as Error).message);
    return { cashPendingFen: 0, cashAvailableFen: 0, cashTotalFen: 0, lockedFen: 0 };
  }
}

function buildCommissionAllocations(rows: CommissionRow[], amountFen: number): CommissionAllocation[] {
  let remaining = amountFen;
  const allocations: CommissionAllocation[] = [];
  for (const row of rows) {
    if (remaining <= 0) break;
    const allocatedFen = Number(row.allocated_fen ?? 0);
    const unlockedFen = Math.max(0, Number(row.commission_fen || 0) - allocatedFen);
    if (unlockedFen <= 0) continue;
    const pickedFen = Math.min(unlockedFen, remaining);
    allocations.push({ commissionId: row.id, amountFen: pickedFen });
    remaining -= pickedFen;
  }
  return remaining <= 0 ? allocations : [];
}

export async function createWithdrawalRequest(args: {
  userId: string;
  amountFen: number;
  profile: Partial<PayoutProfile>;
}): Promise<{ ok: true; request: WithdrawalRequestRow; profile: PayoutProfile } | { ok: false; error: string }> {
  const pool = getPool();
  if (!pool) return { ok: false, error: "数据库未配置" };
  const checked = validatePayoutProfile(args.profile);
  if (!checked.ok) return checked;
  const amountFen = Math.floor(Number(args.amountFen) || 0);
  if (!Number.isFinite(amountFen) || amountFen <= 0) {
    return { ok: false, error: "请输入正确的提现金额" };
  }
  if (amountFen < MIN_WITHDRAWAL_FEN) {
    return { ok: false, error: "满 ¥100.00 才可提现" };
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: commissionRows } = await client.query(
      `SELECT
         c.id,
         c.commission_fen,
         COALESCE(alloc.allocated_fen, 0)::bigint AS allocated_fen
        FROM referral_commissions c
         LEFT JOIN (
           SELECT
             rwri.commission_id,
             SUM(rwri.amount_fen)::bigint AS allocated_fen
           FROM referral_withdrawal_request_items rwri
           JOIN referral_withdrawal_requests rwr
             ON rwr.id = rwri.request_id
          WHERE rwr.status IN ('pending', 'paid')
          GROUP BY rwri.commission_id
         ) alloc
           ON alloc.commission_id = c.id
        WHERE c.inviter_id = $1
          AND c.status = 'available'
        ORDER BY c.created_at ASC, c.id ASC
        FOR UPDATE OF c`,
      [args.userId],
    );
    const availableRows = (commissionRows as Array<{ id?: unknown; commission_fen?: unknown }>).map((row) => ({
      id: String(row.id ?? ""),
      commission_fen: Number(row.commission_fen ?? 0),
      allocated_fen: Number((row as { allocated_fen?: unknown }).allocated_fen ?? 0),
    }));
    const availableFen = availableRows.reduce(
      (sum, row) => sum + Math.max(0, row.commission_fen - Number(row.allocated_fen ?? 0)),
      0,
    );
    if (availableFen < MIN_WITHDRAWAL_FEN) {
      await client.query("ROLLBACK");
      return { ok: false, error: "当前没有可提现余额" };
    }
    if (amountFen > availableFen) {
      await client.query("ROLLBACK");
      return { ok: false, error: "提现金额不能超过可提现余额" };
    }
    const allocations = buildCommissionAllocations(availableRows, amountFen);
    if (!allocations.length) {
      await client.query("ROLLBACK");
      return { ok: false, error: "提现金额不能超过可提现余额" };
    }

    const saved = await saveUserPayoutProfile(args.userId, checked.profile, client);
    if (!saved) {
      await client.query("ROLLBACK");
      return { ok: false, error: "保存收款信息失败，请稍后重试" };
    }

    const { rows } = await client.query(
      `INSERT INTO referral_withdrawal_requests
         (user_id, amount_fen, payout_method, account_name, alipay_account, bank_name, bank_card_no, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING *`,
      [
        args.userId,
        amountFen,
        saved.payoutMethod,
        saved.accountName,
        saved.payoutMethod === "alipay" ? saved.alipayAccount : null,
        saved.payoutMethod === "bank" ? saved.bankName : null,
        saved.payoutMethod === "bank" ? saved.bankCardNo : null,
      ],
    );
    const request = mapRequest(rows[0]);
    if (!request) {
      await client.query("ROLLBACK");
      return { ok: false, error: "提交提现申请失败，请稍后重试" };
    }
    const allocationValues = allocations
      .map((_, index) => {
        const offset = index * 3;
        return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
      })
      .join(", ");
    const allocationParams = allocations.flatMap((allocation) => [
      request.id,
      allocation.commissionId,
      allocation.amountFen,
    ]);
    const allocationResult = await client.query(
      `INSERT INTO referral_withdrawal_request_items
         (request_id, commission_id, amount_fen)
       VALUES ${allocationValues}`,
      allocationParams,
    );
    if (allocationResult.rowCount !== allocations.length) {
      await client.query("ROLLBACK");
      return { ok: false, error: "提交提现申请失败，请稍后重试" };
    }
    await client.query("COMMIT");
    return {
      ok: true,
      request,
      profile: saved,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("[referral-withdrawals] createWithdrawalRequest failed:", (err as Error).message);
    return { ok: false, error: "提交提现申请失败，请稍后重试" };
  } finally {
    client.release();
  }
}

export async function listWithdrawalRequests(opts: {
  page?: number;
  pageSize?: number;
  status?: WithdrawalStatus | "all";
  search?: string;
  payoutMethod?: PayoutMethod | "all";
  createdFrom?: string;
  createdTo?: string;
  minAmountFen?: number;
  maxAmountFen?: number;
  exportAll?: boolean;
}): Promise<WithdrawalQueueResult> {
  const pool = getPool();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(opts.exportAll ? 5000 : 100, Math.max(1, opts.pageSize ?? 20));
  const emptySummary: WithdrawalQueueSummary = {
    totalCount: 0,
    totalAmountFen: 0,
    pendingCount: 0,
    pendingAmountFen: 0,
    paidCount: 0,
    paidAmountFen: 0,
    rejectedCount: 0,
    rejectedAmountFen: 0,
    alipayCount: 0,
    bankCount: 0,
  };
  if (!pool) return { rows: [], total: 0, page, pageSize, summary: emptySummary };
  try {
    const params: unknown[] = [];
    const conds: string[] = [];
    if (opts.status && opts.status !== "all") {
      params.push(opts.status);
      conds.push(`rwr.status = $${params.length}`);
    }
    if (opts.payoutMethod && opts.payoutMethod !== "all") {
      params.push(opts.payoutMethod);
      conds.push(`rwr.payout_method = $${params.length}`);
    }
    if (opts.createdFrom) {
      params.push(opts.createdFrom);
      conds.push(`rwr.created_at >= $${params.length}::timestamptz`);
    }
    if (opts.createdTo) {
      params.push(opts.createdTo);
      conds.push(`rwr.created_at < ($${params.length}::date + interval '1 day')`);
    }
    if (typeof opts.minAmountFen === "number" && Number.isFinite(opts.minAmountFen)) {
      params.push(Math.max(0, Math.floor(opts.minAmountFen)));
      conds.push(`rwr.amount_fen >= $${params.length}`);
    }
    if (typeof opts.maxAmountFen === "number" && Number.isFinite(opts.maxAmountFen)) {
      params.push(Math.max(0, Math.floor(opts.maxAmountFen)));
      conds.push(`rwr.amount_fen <= $${params.length}`);
    }
    const search = str(opts.search);
    if (search) {
      params.push(`%${search}%`);
      conds.push(`(
        u.phone ILIKE $${params.length}
        OR u.nickname ILIKE $${params.length}
        OR rwr.id::text ILIKE $${params.length}
      )`);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const offset = (page - 1) * pageSize;
    const limitParam = params.length + 1;
    const offsetParam = params.length + 2;
    const pagingSql = opts.exportAll ? "" : `LIMIT $${limitParam} OFFSET $${offsetParam}`;
    const listParams = opts.exportAll ? params : [...params, pageSize, offset];
    const [listResult, summaryResult] = await Promise.all([
      pool.query(
      `SELECT
         rwr.*,
         u.phone AS user_phone,
         u.nickname AS user_nickname,
         count(*) OVER() AS total_count
       FROM referral_withdrawal_requests rwr
       JOIN users u ON u.id = rwr.user_id
       ${where}
	       ORDER BY
	         CASE rwr.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END,
	         rwr.created_at DESC
	       ${pagingSql}`,
	      listParams,
      ),
      pool.query(
        `SELECT
           COUNT(*)::bigint AS total_count,
           COALESCE(SUM(rwr.amount_fen), 0)::bigint AS total_amount_fen,
           COUNT(*) FILTER (WHERE rwr.status = 'pending')::bigint AS pending_count,
           COALESCE(SUM(rwr.amount_fen) FILTER (WHERE rwr.status = 'pending'), 0)::bigint AS pending_amount_fen,
           COUNT(*) FILTER (WHERE rwr.status = 'paid')::bigint AS paid_count,
           COALESCE(SUM(rwr.amount_fen) FILTER (WHERE rwr.status = 'paid'), 0)::bigint AS paid_amount_fen,
           COUNT(*) FILTER (WHERE rwr.status = 'rejected')::bigint AS rejected_count,
           COALESCE(SUM(rwr.amount_fen) FILTER (WHERE rwr.status = 'rejected'), 0)::bigint AS rejected_amount_fen,
           COUNT(*) FILTER (WHERE rwr.payout_method = 'alipay')::bigint AS alipay_count,
           COUNT(*) FILTER (WHERE rwr.payout_method = 'bank')::bigint AS bank_count
         FROM referral_withdrawal_requests rwr
         JOIN users u ON u.id = rwr.user_id
         ${where}`,
        params,
      ),
    ]);
    const rows = listResult.rows;
    const total = rows.length ? Number((rows[0] as { total_count?: unknown }).total_count ?? 0) : 0;
    const summaryRow = summaryResult.rows[0] as Record<string, unknown> | undefined;
    return {
      rows: (rows as Record<string, unknown>[]).map((row) => ({
        ...(mapRequest(row) as WithdrawalRequestRow),
        user_phone: (row.user_phone as string | null) ?? null,
        user_nickname: (row.user_nickname as string | null) ?? null,
      })),
      total,
      page,
      pageSize,
      summary: {
        totalCount: Number(summaryRow?.total_count ?? 0),
        totalAmountFen: Number(summaryRow?.total_amount_fen ?? 0),
        pendingCount: Number(summaryRow?.pending_count ?? 0),
        pendingAmountFen: Number(summaryRow?.pending_amount_fen ?? 0),
        paidCount: Number(summaryRow?.paid_count ?? 0),
        paidAmountFen: Number(summaryRow?.paid_amount_fen ?? 0),
        rejectedCount: Number(summaryRow?.rejected_count ?? 0),
        rejectedAmountFen: Number(summaryRow?.rejected_amount_fen ?? 0),
        alipayCount: Number(summaryRow?.alipay_count ?? 0),
        bankCount: Number(summaryRow?.bank_count ?? 0),
      },
    };
  } catch (err) {
    console.error("[referral-withdrawals] listWithdrawalRequests failed:", (err as Error).message);
    return { rows: [], total: 0, page, pageSize, summary: emptySummary };
  }
}

export async function getWithdrawalRequest(id: string): Promise<AdminWithdrawalRow | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT
         rwr.*,
         u.phone AS user_phone,
         u.nickname AS user_nickname
       FROM referral_withdrawal_requests rwr
       JOIN users u ON u.id = rwr.user_id
       WHERE rwr.id = $1`,
      [id],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      ...(mapRequest(row) as WithdrawalRequestRow),
      user_phone: (row.user_phone as string | null) ?? null,
      user_nickname: (row.user_nickname as string | null) ?? null,
    };
  } catch (err) {
    console.error("[referral-withdrawals] getWithdrawalRequest failed:", (err as Error).message);
    return null;
  }
}

export async function updateWithdrawalRequestStatus(args: {
  id: string;
  status: "paid" | "rejected";
  adminNote?: string;
}): Promise<WithdrawalActionResult> {
  const pool = getPool();
  if (!pool) return { ok: false, request: null };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT * FROM referral_withdrawal_requests WHERE id = $1 FOR UPDATE`,
      [args.id],
    );
    const current = mapRequest(rows[0]);
    if (!current) {
      await client.query("ROLLBACK");
      return { ok: false, request: null };
    }
    if (current.status !== "pending") {
      await client.query("ROLLBACK");
      return { ok: true, request: current };
    }
    if (args.status === "paid") {
      await client.query(
        `UPDATE referral_commissions
            SET status = 'withdrawn',
                withdrawn_at = now(),
                updated_at = now(),
                withdrawal_request_id = $1
          WHERE id IN (
            SELECT commission_id
              FROM referral_withdrawal_request_items
             WHERE request_id = $1
          )
            AND inviter_id = $2
            AND status = 'available'`,
        [current.id, current.user_id],
      );
    }
    if (args.status === "rejected") {
      await client.query(
        `UPDATE referral_commissions
            SET status = 'available',
                withdrawn_at = null,
                updated_at = now(),
                withdrawal_request_id = null
          WHERE withdrawal_request_id = $1
            AND inviter_id = $2
            AND status = 'withdrawn'`,
        [current.id, current.user_id],
      );
    }
    const { rows: updatedRows } = await client.query(
      `UPDATE referral_withdrawal_requests
          SET status = $1,
              admin_note = $2,
              processed_at = now(),
              updated_at = now()
        WHERE id = $3
        RETURNING *`,
      [args.status, str(args.adminNote) || null, args.id],
    );
    await client.query("COMMIT");
    return { ok: true, request: mapRequest(updatedRows[0]) };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("[referral-withdrawals] updateWithdrawalRequestStatus failed:", (err as Error).message);
    return { ok: false, request: null };
  } finally {
    client.release();
  }
}
