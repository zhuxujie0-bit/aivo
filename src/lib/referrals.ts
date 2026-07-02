// 邀请好友 (referrals) 数据访问层 + 确定性邀请码编解码。
//
// 复用 src/lib/pg.ts 的 getPool()（self-hosted PG），与 credits.ts 同款 fail-soft 约定：
// 库未配置 / 查询失败 → 返回中性值（null / 空 stats / 不抛），调用方据此降级，不 500。
//
// 邀请码不入库 —— 直接把用户 UUID（16 字节）做 Crockford base32 编码得到稳定、可逆的码：
//   · 确定性：同一 user_id 永远得到同一码（referralCodeFor）。
//   · 可逆：resolveInviter 直接把码解回 UUID，无需扫表（O(1) 定位 inviter）。
//   · 友好：Crockford 字母表去掉易混字符（I L O U），统一大写。
//
// 注册阶段只记录邀请关系；真正奖励在好友购买个人版套餐并支付成功后结算。
import { getPool } from "@/lib/pg";
import { refundCredits } from "@/lib/credits";

// 新分销规则：邀请人获得好友个人版会员订单金额 20% 现金返佣；好友获得 10% 额外算力。
export const REFERRAL_CASH_COMMISSION_RATE = 0.2;
export const REFERRAL_FRIEND_BONUS_RATE = 0.1;

// Crockford base32 字母表（去掉 I L O U，避免人眼/手输歧义）。
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CROCKFORD_INDEX: Record<string, number> = {};
for (let i = 0; i < CROCKFORD.length; i++) CROCKFORD_INDEX[CROCKFORD[i]] = i;
// 解码归一：Crockford 把 I/L→1、O→0、去连字符；统一大写。
const NORMALIZE: Record<string, string> = { I: "1", L: "1", O: "0" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** UUID（16 字节）→ 32 字节序列的字节数组。非法 UUID 返回 null。 */
function uuidToBytes(uuid: string): Uint8Array | null {
  if (!UUID_RE.test(uuid)) return null;
  const hex = uuid.replace(/-/g, "");
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** 16 字节 → 标准带连字符的小写 UUID 字符串。 */
function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * 用户 ID → 稳定邀请码（Crockford base32，大写，无连字符）。
 * 16 字节 → 26 个 base32 字符。非 UUID 形态（理论上不应出现）回退为原值大写。
 */
export function referralCodeFor(userId: string): string {
  const bytes = uuidToBytes(userId);
  if (!bytes) return userId.toUpperCase();
  // 大端逐位累积：把 128 位整数按 5 bit 一组转成 base32。
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(value >>> bits) & 0x1f];
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 0x1f];
  return out;
}

/**
 * 邀请码 → user_id（UUID 小写）。解析失败（空 / 字符非法 / 长度不对）返回 null。
 * 纯解码，不查库 —— 调用方拿到 id 后再 findUserById 确认 inviter 存在。
 */
export function decodeReferralCode(code: string): string | null {
  if (!code) return null;
  const clean = code.trim().toUpperCase().replace(/-/g, "");
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const norm = NORMALIZE[ch] ?? ch;
    const idx = CROCKFORD_INDEX[norm];
    if (idx === undefined) return null; // 非法字符 → 不是本系统的码
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  if (bytes.length !== 16) return null; // 必须正好解出 16 字节（128 位 UUID）
  return bytesToUuid(Uint8Array.from(bytes));
}

export interface ReferralStats {
  invitedCount: number;      // 我成功邀请的好友数
  creditsEarned: number;     // 旧字段兼容：历史算力邀请奖励
  cashPendingFen: number;    // 待结算现金返佣（分）
  cashAvailableFen: number;  // 可提现现金返佣（分）
  cashTotalFen: number;      // 累计现金返佣（分）
}

/**
 * invite 页统计：邀请好友数 + 现金返佣统计。
 * fail-soft：库未配置 / 出错 → 全 0（页面显示真实 0，而非崩溃）。
 */
export async function getReferralStats(inviterId: string): Promise<ReferralStats> {
  const pool = getPool();
  if (!pool) return { invitedCount: 0, creditsEarned: 0, cashPendingFen: 0, cashAvailableFen: 0, cashTotalFen: 0 };
  try {
    const [refRes, cashRes] = await Promise.all([
      pool.query(
      `SELECT
         COUNT(*)::int AS invited,
         COUNT(*) FILTER (WHERE rewarded)::int AS rewarded
       FROM referrals WHERE inviter_id = $1`,
      [inviterId],
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(commission_fen), 0)::int AS total,
           COALESCE(SUM(commission_fen) FILTER (WHERE status = 'pending' AND available_at > now()), 0)::int AS pending,
           COALESCE(SUM(commission_fen) FILTER (WHERE status = 'available' OR (status = 'pending' AND available_at <= now())), 0)::int AS available
         FROM referral_commissions
         WHERE inviter_id = $1 AND status NOT IN ('withdrawn', 'cancelled')`,
        [inviterId],
      ).catch(() => ({ rows: [{ total: 0, pending: 0, available: 0 }] })),
    ]);
    const invited = Number((refRes.rows[0] as { invited?: unknown })?.invited ?? 0);
    const rewarded = Number((refRes.rows[0] as { rewarded?: unknown })?.rewarded ?? 0);
    const cash = cashRes.rows[0] as { total?: unknown; pending?: unknown; available?: unknown } | undefined;
    return {
      invitedCount: invited,
      creditsEarned: rewarded * 100,
      cashPendingFen: Number(cash?.pending ?? 0),
      cashAvailableFen: Number(cash?.available ?? 0),
      cashTotalFen: Number(cash?.total ?? 0),
    };
  } catch (err) {
    console.error("[referrals] getReferralStats failed:", (err as Error).message);
    return { invitedCount: 0, creditsEarned: 0, cashPendingFen: 0, cashAvailableFen: 0, cashTotalFen: 0 };
  }
}

export interface RecordReferralResult {
  recorded: boolean;          // 本次是否新建了 referral（false = 早已存在 / 自邀 / 出错）
  rewarded: boolean;          // 本次是否完成了双方发放
  reason?: "self" | "duplicate" | "inviter_missing" | "db" | "ok";
}

/**
 * 记录一次邀请关系（一次性，强幂等）。
 * 仅应在「被邀请人是本次新注册」时调用（见 /api/sms/verify 接入点）。
 *
 * 幂等 / 防滥用三道闸：
 *   1. inviterId === inviteeId → 自邀，拒绝。
 *   2. referrals.UNIQUE(invitee_id)：同一被邀请人第二次 INSERT 冲突 → recorded=false，不发放。
 * 新规则下注册不再发放算力，等待被邀请人购买个人版套餐后再结算。
 */
export async function recordReferral(
  inviterId: string,
  inviteeId: string,
): Promise<RecordReferralResult> {
  if (!inviterId || !inviteeId || inviterId === inviteeId) {
    return { recorded: false, rewarded: false, reason: "self" };
  }
  const pool = getPool();
  if (!pool) return { recorded: false, rewarded: false, reason: "db" };

  // 1) 记录关系 —— UNIQUE(invitee_id) 保证只成一次。ON CONFLICT DO NOTHING：
  //    被邀请人若已被记过（重复登录 / 并发），rowCount=0 → 不发放。
  let inserted = false;
  try {
    const { rowCount } = await pool.query(
      `INSERT INTO referrals (inviter_id, invitee_id)
       VALUES ($1, $2)
       ON CONFLICT (invitee_id) DO NOTHING`,
      [inviterId, inviteeId],
    );
    inserted = (rowCount ?? 0) > 0;
  } catch (err) {
    console.error("[referrals] insert failed:", (err as Error).message);
    return { recorded: false, rewarded: false, reason: "db" };
  }
  if (!inserted) {
    return { recorded: false, rewarded: false, reason: "duplicate" };
  }

  return { recorded: true, rewarded: false, reason: "ok" };
}

export const recordReferralAndReward = recordReferral;

function isReferralEligiblePlanTitle(title: string): boolean {
  // Purchasable plan packages include personal subscriptions and enterprise tiers.
  // Custom enterprise is contact-only today, but keep the guard in case it is ever
  // inserted into credit_packages later.
  return !/定制/.test(title);
}

export async function settleReferralForPaidOrder(outTradeNo: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    const { rows } = await pool.query(
      `SELECT
         o.id AS order_id, o.user_id AS invitee_id, o.amount_fen, o.credits, o.status,
         cp.title, cp.package_type,
         r.id AS referral_id, r.inviter_id
       FROM orders o
       JOIN credit_packages cp ON cp.id = o.package_id
       LEFT JOIN referrals r ON r.invitee_id = o.user_id
       WHERE o.out_trade_no = $1
       LIMIT 1`,
      [outTradeNo],
    );
    const row = rows[0] as
      | {
          order_id: string;
          invitee_id: string;
          amount_fen: number;
          credits: number;
          status: string;
          title: string;
          package_type: string;
          referral_id: string | null;
          inviter_id: string | null;
        }
      | undefined;
    if (!row || row.status !== "paid" || row.package_type !== "plan" || !row.referral_id || !row.inviter_id) return;
    if (!isReferralEligiblePlanTitle(row.title)) return;

    const commissionFen = Math.max(0, Math.floor(Number(row.amount_fen) * REFERRAL_CASH_COMMISSION_RATE));
    const friendBonusCredits = Math.max(0, Math.floor(Number(row.credits) * REFERRAL_FRIEND_BONUS_RATE));
    if (commissionFen <= 0 && friendBonusCredits <= 0) return;

    await pool.query(
      `INSERT INTO referral_commissions
         (referral_id, order_id, inviter_id, invitee_id, order_amount_fen, commission_fen, friend_bonus_credits, status, available_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', now() + interval '3 days')
       ON CONFLICT (order_id) DO NOTHING`,
      [
        row.referral_id,
        row.order_id,
        row.inviter_id,
        row.invitee_id,
        row.amount_fen,
        commissionFen,
        friendBonusCredits,
      ],
    );

    if (friendBonusCredits > 0) {
      await refundCredits(
        row.invitee_id,
        friendBonusCredits,
        "referral-friend-bonus",
        `referral:friend-bonus:${row.order_id}`,
      );
    }

    await pool.query(`UPDATE referrals SET rewarded = TRUE WHERE id = $1`, [row.referral_id]);
  } catch (err) {
    console.error("[referrals] settleReferralForPaidOrder failed:", (err as Error).message);
  }
}
